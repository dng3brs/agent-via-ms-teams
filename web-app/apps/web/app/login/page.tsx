import { authenticated } from "@/lib/auth";
import { redirect } from "next/navigation";
import Login from "./login";
export default async function Page() { if (await authenticated()) redirect("/expenses"); return <Login/>; }
