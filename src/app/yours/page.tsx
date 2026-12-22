import type { Metadata } from "next";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { YoursList } from "@/components/yours-list";
import site from "@/lib/site.json";

export const metadata: Metadata = { title: `Yours · ${site.name}`, description: "The campaigns you started and the ones you pledged to." };

export default function YoursPage() {
  return (
    <>
      <Header />
      <main>
        <YoursList />
      </main>
      <Footer />
    </>
  );
}
