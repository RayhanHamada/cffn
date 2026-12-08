import { useState } from "react";

const TOKENS =
    /(?<token>\/\/[^\n]*|"[^"\n]*"|`[^`]*`|\b(?:async|await|const|export|extends|from|function|import|interface|new|readonly|return|satisfies|type|void)\b|\b\d+(?:\.\d+)?\b)/gu;

type TokenClass = (token: string) => string;

const tokenClass: TokenClass = (token) => {
    if (token.startsWith("//")) {
        return "text-fd-muted-foreground italic";
    }

    if (token.startsWith('"') || token.startsWith("`")) {
        return "text-fd-success";
    }

    if (/^\d/u.test(token)) {
        return "text-fd-warning";
    }

    return "text-fd-info";
};

interface CodeProps {
    readonly children: string;
}

export const Code = ({ children }: CodeProps) => {
    const parts = children.split(TOKENS);

    return (
        <pre className="landing-code overflow-x-auto px-5 py-4 font-mono text-xs leading-6">
            <code>
                {parts.map((part, index) =>
                    index % 2 === 1 ? (
                        <span
                            className={tokenClass(part)}
                            key={`${index}-${part}`}
                        >
                            {part}
                        </span>
                    ) : (
                        part
                    )
                )}
            </code>
        </pre>
    );
};

interface WindowProps {
    readonly file: string;
    readonly children: string;
}

export const CodeWindow = ({ file, children }: WindowProps) => (
    <div className="border-fd-border bg-fd-card min-w-0 overflow-hidden rounded-xl border shadow-2xl shadow-black/5 dark:shadow-black/40">
        <div className="border-fd-border flex items-center gap-2 border-b px-4 py-2.5">
            <span className="bg-fd-error/70 size-2.5 rounded-full" />
            <span className="bg-fd-warning/70 size-2.5 rounded-full" />
            <span className="bg-fd-success/70 size-2.5 rounded-full" />
            <span className="text-fd-muted-foreground ml-2 font-mono text-xs">
                {file}
            </span>
        </div>
        <Code>{children}</Code>
    </div>
);

export const INSTALL_COMMAND = "npm i @cffn/cffn";
export const SKILLS_INSTALL_COMMAND = "npx skills@latest add rayhanhamada/cffn";

export const CommandPill = ({ command }: { readonly command: string }) => {
    const [copied, setCopied] = useState(false);

    const copy = () => {
        setCopied(true);

        navigator.clipboard.writeText(command).catch(() => {
            setCopied(false);
        });

        setTimeout(() => {
            setCopied(false);
        }, 1600);
    };

    return (
        <div className="border-fd-border bg-fd-card/70 inline-flex items-center gap-3 rounded-full border py-1.5 pr-1.5 pl-4 font-mono text-sm shadow-sm backdrop-blur">
            <span aria-hidden className="text-fd-muted-foreground">
                $
            </span>
            <span>{command}</span>
            <button
                className="border-fd-border bg-fd-background text-fd-muted-foreground hover:text-fd-foreground focus-visible:outline-fd-ring rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                onClick={copy}
                type="button"
            >
                {copied ? "Copied" : "Copy"}
            </button>
        </div>
    );
};

export const InstallPill = () => <CommandPill command={INSTALL_COMMAND} />;
