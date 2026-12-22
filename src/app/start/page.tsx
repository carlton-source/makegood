import type { Metadata } from "next";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { StartForm } from "@/components/start-form";
import site from "@/lib/site.json";

export const metadata: Metadata = { title: `Start a campaign · ${site.name}` };

export default function StartPage() {
  return (
    <>
      <Header start={false} />
      <main>
        <StartForm />
      </main>
      <Footer grass={false} />
    </>
  );
}
