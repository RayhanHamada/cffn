import durableObjects from "../../../../skills/cffn-durable-objects/SKILL.md?raw";
import testing from "../../../../skills/cffn-testing/SKILL.md?raw";
import workerHandlers from "../../../../skills/cffn-worker-handlers/SKILL.md?raw";
import workflows from "../../../../skills/cffn-workflows/SKILL.md?raw";

const DISCOVERY_SCHEMA =
    "https://schemas.agentskills.io/discovery/0.2.0/schema.json";

const FRONTMATTER = /^---\r?\n(?<yaml>[\s\S]*?)\r?\n---/u;
const NAME_FIELD = /^name:[ \t]*(?<value>.+)$/mu;
const DESCRIPTION_FIELD = /^description:[ \t]*(?<value>.+)$/mu;

/**
 * Skill sources keyed by folder name, in the order the index lists them.
 * Adding a skill here also publishes it at
 * `/.well-known/agent-skills/<name>/SKILL.md`.
 */
export const SKILL_SOURCES = new Map([
    ["cffn-durable-objects", durableObjects],
    ["cffn-testing", testing],
    ["cffn-worker-handlers", workerHandlers],
    ["cffn-workflows", workflows],
]);

interface SkillArtifact {
    readonly name: string;
    readonly description: string;
}

interface DiscoveryEntry extends SkillArtifact {
    readonly type: "skill-md";
    readonly url: string;
    readonly digest: string;
}

interface DiscoveryIndex {
    readonly $schema: string;
    readonly skills: DiscoveryEntry[];
}

const encoder = new TextEncoder();

const readField = (yaml: string, pattern: RegExp) =>
    pattern.exec(yaml)?.groups?.value.trim() ?? "";

const readArtifact = (fallbackName: string, source: string) => {
    const yaml = FRONTMATTER.exec(source)?.groups?.yaml ?? "";

    return {
        name: readField(yaml, NAME_FIELD) || fallbackName,
        description: readField(yaml, DESCRIPTION_FIELD),
    };
};

const toHex = (bytes: Uint8Array) =>
    [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const digest = async (source: string) => {
    const hash = await crypto.subtle.digest("SHA-256", encoder.encode(source));

    return `sha256:${toHex(new Uint8Array(hash))}`;
};

const buildIndex = async () => {
    const entries = [...SKILL_SOURCES];

    const skills = await Promise.all(
        entries.map(async ([fallbackName, source]) => {
            const artifact = readArtifact(fallbackName, source);

            return {
                type: "skill-md",
                name: artifact.name,
                description: artifact.description,
                url: `/.well-known/agent-skills/${artifact.name}/SKILL.md`,
                digest: await digest(source),
            } satisfies DiscoveryEntry;
        })
    );

    return { $schema: DISCOVERY_SCHEMA, skills } satisfies DiscoveryIndex;
};

let indexPromise: Promise<DiscoveryIndex> | undefined;

export const getSkillsIndex = async () => {
    indexPromise ??= buildIndex();

    return await indexPromise;
};
