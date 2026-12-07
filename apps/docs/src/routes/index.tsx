import { createFileRoute, Link } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";

import { baseOptions } from "@/lib/layout.shared";

const Home = () => (
    <HomeLayout {...baseOptions()}>
        <div className="flex flex-1 flex-col justify-center px-4 py-8 text-center">
            <h1 className="mb-4 text-xl font-medium">cffn documentation</h1>
            <Link
                to="/docs/{-$splat}"
                params={{ splat: "" }}
                className="bg-fd-primary text-fd-primary-foreground mx-auto rounded-lg px-3 py-2 text-sm font-medium"
            >
                Open docs
            </Link>
        </div>
    </HomeLayout>
);

export const Route = createFileRoute("/")({
    component: Home,
});
