import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const SKILLS_ROOT = path.resolve(import.meta.dirname, "../skills");

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const FRONTMATTER_PATTERN = /^---\r?\n(?<yaml>[\s\S]*?)\r?\n---\r?\n?/u;

const FIELD_PATTERN =
    /^(?<indent>\s*)(?<key>[^:\s][^:]*):(?:\s*(?<value>.*))?$/u;

const LINK_PATTERN = /\]\((?<target>[^)\s]+)(?:\s+"[^"]*")?\)/gu;

const ALLOWED_FIELDS = new Set([
    "allowed-tools",
    "compatibility",
    "description",
    "license",
    "metadata",
    "name",
]);

const MAX_NAME_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 1024;
const MAX_COMPATIBILITY_LENGTH = 500;
const MAX_LINES = 500;

type YamlNode =
    | { readonly kind: "scalar"; readonly value: string }
    | { readonly kind: "map"; readonly entries: Map<string, YamlNode> };

const failures: string[] = [];
let checked = 0;

const fail = (skill: string, message: string) => {
    failures.push(`${skill}: ${message}`);
};

const unquote = (value: string) => {
    const trimmed = value.trim();

    if (trimmed.length < 2) {
        return trimmed;
    }

    const [first] = trimmed;
    const last = trimmed.at(-1);

    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        return trimmed.slice(1, -1);
    }

    return trimmed;
};

const indentWidth = (indent: string) => {
    let width = 0;

    for (const character of indent) {
        width = character === " " ? width + 1 : width + 4;
    }

    return width;
};

const parseFrontmatter = (source: string) => {
    const match = FRONTMATTER_PATTERN.exec(source);

    if (match === null) {
        return null;
    }

    const fields = new Map<string, YamlNode>();
    const errors: string[] = [];
    let parent: string | null = null;
    let parentIndent = 0;

    for (const rawLine of (match.groups?.yaml ?? "").split(/\r?\n/u)) {
        const line = rawLine.trimEnd();

        const isData = line.trim().length > 0 && !line.trim().startsWith("#");

        if (isData) {
            const field = FIELD_PATTERN.exec(line);

            if (field === null) {
                errors.push(`unparseable frontmatter line: ${line}`);
            } else {
                const indent = field.groups?.indent ?? "";
                const key = (field.groups?.key ?? "").trim();
                const rawValue = field.groups?.value ?? "";

                if (indent.length === 0) {
                    parent = key;
                    parentIndent = 0;
                    fields.set(
                        key,
                        rawValue.trim().length === 0
                            ? { kind: "map", entries: new Map() }
                            : { kind: "scalar", value: unquote(rawValue) }
                    );
                } else if (parent === null) {
                    errors.push(`nested key without a parent: ${line}`);
                } else if (indentWidth(indent) <= parentIndent) {
                    errors.push(`unexpected indentation: ${line}`);
                } else {
                    const container = fields.get(parent);

                    if (container?.kind === "map") {
                        container.entries.set(key, {
                            kind: "scalar",
                            value: unquote(rawValue),
                        });
                    } else {
                        errors.push(`cannot nest under scalar "${parent}"`);
                    }
                }
            }
        }
    }

    return { body: source.slice(match[0].length), errors, fields };
};

const scalar = (fields: Map<string, YamlNode>, key: string) => {
    const node = fields.get(key);

    return node?.kind === "scalar" ? node.value : null;
};

const validateMetadata = (skill: string, entries: Map<string, YamlNode>) => {
    for (const [key, node] of entries) {
        if (node.kind !== "scalar") {
            fail(skill, `metadata.${key} must be a scalar string`);
        }
    }
};

const validateLinks = (skill: string, directory: string, body: string) => {
    for (const link of body.matchAll(LINK_PATTERN)) {
        const target = link.groups?.target ?? "";

        if (
            target.startsWith("#") ||
            target.includes("://") ||
            target.startsWith("mailto:")
        ) {
            continue;
        }

        const [file] = target.split(/[#?]/u);

        if (file === undefined || file.length === 0) {
            fail(skill, `empty relative link: ${target}`);
        } else if (!existsSync(path.join(directory, file))) {
            fail(skill, `broken relative link: ${target}`);
        }
    }
};

const validateSkill = async (directoryName: string) => {
    const directory = path.join(SKILLS_ROOT, directoryName);
    const skillPath = path.join(directory, "SKILL.md");

    if (!existsSync(skillPath)) {
        fail(directoryName, "missing SKILL.md");

        return;
    }

    const source = await readFile(skillPath, "utf-8");
    const parsed = parseFrontmatter(source);

    if (parsed === null) {
        fail(directoryName, "missing YAML frontmatter");

        return;
    }

    for (const error of parsed.errors) {
        fail(directoryName, error);
    }

    for (const key of parsed.fields.keys()) {
        if (!ALLOWED_FIELDS.has(key)) {
            fail(directoryName, `unknown frontmatter field "${key}"`);
        }
    }

    const name = scalar(parsed.fields, "name");
    const description = scalar(parsed.fields, "description");

    if (name === null || name.length === 0) {
        fail(directoryName, 'frontmatter requires a string "name"');
    } else {
        if (name.length > MAX_NAME_LENGTH) {
            fail(directoryName, `name exceeds ${MAX_NAME_LENGTH} characters`);
        }

        if (!NAME_PATTERN.test(name)) {
            fail(
                directoryName,
                "name must use lowercase letters, digits, and single hyphens"
            );
        }

        if (name !== directoryName) {
            fail(directoryName, `name "${name}" must match the folder name`);
        }
    }

    if (description === null || description.length === 0) {
        fail(directoryName, 'frontmatter requires a string "description"');
    } else if (description.length > MAX_DESCRIPTION_LENGTH) {
        fail(
            directoryName,
            `description exceeds ${MAX_DESCRIPTION_LENGTH} characters`
        );
    }

    const compatibility = scalar(parsed.fields, "compatibility");

    if (
        compatibility !== null &&
        compatibility.length > MAX_COMPATIBILITY_LENGTH
    ) {
        fail(
            directoryName,
            `compatibility exceeds ${MAX_COMPATIBILITY_LENGTH} characters`
        );
    }

    const metadata = parsed.fields.get("metadata");

    if (metadata?.kind === "map") {
        validateMetadata(directoryName, metadata.entries);
    }

    if (parsed.body.trim().length === 0) {
        fail(directoryName, "SKILL.md body is empty");
    }

    const lines = source.split(/\r?\n/u).length;

    if (lines > MAX_LINES) {
        fail(directoryName, `SKILL.md has ${lines} lines; max is ${MAX_LINES}`);
    }

    validateLinks(directoryName, directory, parsed.body);

    checked += 1;
};

const main = async () => {
    const entries = await readdir(SKILLS_ROOT, { withFileTypes: true });

    const directories = entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => entry.name)
        .toSorted();

    if (directories.length === 0) {
        process.stderr.write(`No skills found in ${SKILLS_ROOT}\n`);
        process.exitCode = 1;

        return;
    }

    await Promise.all(
        directories.map(async (name) => {
            await validateSkill(name);
        })
    );

    if (failures.length === 0) {
        process.stdout.write(
            `✓ ${checked} skill(s) valid: ${directories.join(", ")}\n`
        );

        return;
    }

    for (const failure of failures) {
        process.stderr.write(`✗ ${failure}\n`);
    }

    process.stderr.write(
        `\n${failures.length} problem(s) across ${directories.length} skill folder(s)\n`
    );
    process.exitCode = 1;
};

await main();
