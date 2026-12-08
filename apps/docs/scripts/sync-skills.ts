import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const DOCS_ROOT = path.resolve(import.meta.dirname, "..");
const SKILLS_ROOT = path.resolve(DOCS_ROOT, "../../skills");
const OUTPUT_ROOT = path.join(DOCS_ROOT, "content/docs/skills");

const GENERATED_BANNER =
    "{/* Generated from skills/<name>/SKILL.md by `bun run skills`. Do not edit. */}";

const INSTALL_COMMAND = "npx skills@latest add rayhanhamada/cffn";

const FRONTMATTER = /^---\r?\n(?<yaml>[\s\S]*?)\r?\n---\r?\n?/u;
const H1 = /^# .*(?:\r?\n)+/u;

interface SkillPage {
    readonly name: string;
    readonly description: string;
    readonly body: string;
}

interface PageFile {
    readonly current: string;
    readonly next: string;
    readonly target: string;
}

const readField = (yaml: string, key: string) => {
    const pattern = new RegExp(`^${key}:[ \t]*(?<value>.*)$`, "mu");

    return pattern.exec(yaml)?.groups?.value ?? "";
};

const unquote = (value: string) => {
    const trimmed = value.trim();

    return trimmed.startsWith('"') && trimmed.endsWith('"')
        ? trimmed.slice(1, -1)
        : trimmed;
};

const titleFor = (name: string) => {
    const words = name.replace(/^cffn-/u, "").split("-");

    return `${words
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")} skill`;
};

const readSkill = async (name: string) => {
    const source = await readFile(
        path.join(SKILLS_ROOT, name, "SKILL.md"),
        "utf-8"
    );

    const yaml = FRONTMATTER.exec(source)?.groups?.yaml ?? "";

    return {
        name,
        description: unquote(readField(yaml, "description")),
        body: source.replace(FRONTMATTER, "").trimStart().replace(H1, ""),
    };
};

const renderPage = (skill: SkillPage) =>
    [
        "---",
        `title: ${JSON.stringify(titleFor(skill.name))}`,
        `description: ${JSON.stringify(skill.description)}`,
        "---",
        "",
        GENERATED_BANNER,
        "",
        `Install with \`${INSTALL_COMMAND}\`. This page is the \`${skill.name}\` skill.`,
        "",
        skill.body.trim(),
        "",
    ].join("\n");

const readPageFile = async (name: string, next: string) => {
    const target = path.join(OUTPUT_ROOT, `${name}.mdx`);
    const current = existsSync(target) ? await readFile(target, "utf-8") : "";

    return { current, next, target } satisfies PageFile;
};

const writePageFile = async (page: PageFile) => {
    await writeFile(page.target, page.next);
};

const readMeta = async (target: string) =>
    existsSync(target) ? await readFile(target, "utf-8") : "";

const writeMeta = async (target: string, meta: string) => {
    await writeFile(target, meta);
};

const content = async () => {
    const entries = await readdir(SKILLS_ROOT, { withFileTypes: true });

    const names = entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => entry.name)
        .toSorted();

    const skills = await Promise.all(
        names.map(async (name) => await readSkill(name))
    );

    const pages = await Promise.all(
        skills.map(
            async (skill) => await readPageFile(skill.name, renderPage(skill))
        )
    );

    const metaTarget = path.join(OUTPUT_ROOT, "meta.json");

    const meta = `${JSON.stringify(
        { title: "Agent skills", pages: ["index", ...names] },
        null,
        4
    )}\n`;

    return { meta, metaTarget, names, pages };
};

const main = async () => {
    const check = process.argv.includes("--check");

    await mkdir(OUTPUT_ROOT, { recursive: true });

    const { meta, metaTarget, names, pages } = await content();
    const currentMeta = await readMeta(metaTarget);

    const stale = [
        ...pages
            .filter((page) => page.current !== page.next)
            .map((page) => path.relative(DOCS_ROOT, page.target)),
        ...(currentMeta === meta ? [] : [path.relative(DOCS_ROOT, metaTarget)]),
    ];

    if (check) {
        if (stale.length > 0) {
            process.stderr.write(
                `Docs skill pages are stale:\n${stale.map((file) => `  ${file}`).join("\n")}\nRun \`bun run skills\` in apps/docs.\n`
            );
            process.exitCode = 1;

            return;
        }

        process.stdout.write(`✓ ${names.length} skill page(s) in sync\n`);

        return;
    }

    const changed = pages.filter((page) => page.current !== page.next);

    await Promise.all([
        ...changed.map(async (page) => {
            await writePageFile(page);
        }),
        ...(currentMeta === meta ? [] : [writeMeta(metaTarget, meta)]),
    ]);

    process.stdout.write(`✓ ${names.length} skill page(s) synced\n`);
};

await main();
