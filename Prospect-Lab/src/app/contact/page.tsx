import Image from "next/image";
import Link from "next/link";
import { Mail, ExternalLink } from "lucide-react";
import { ContactForm } from "@/components/contact-form";

export const metadata = {
  title: "Contact · Prospect Lab",
  description: "Contact Prospect Lab founder Mayank Tyagi.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="max-w-3xl">
        <div className="text-xs uppercase tracking-[0.22em] text-court">Contact</div>
        <h1 className="mt-2 font-display text-4xl tracking-wide sm:text-5xl">
          Get in touch
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          Questions about the model, data partnerships, recruiting use-cases, or feedback on
          a projection — send a note below.
        </p>
      </div>

      <div className="mt-12 grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
        <article className="glass-panel overflow-hidden rounded-3xl">
          <div className="relative aspect-[4/5] w-full bg-ink">
            <Image
              src="/mayank-tyagi.jpg"
              alt="Mayank Tyagi, founder of Prospect Lab"
              fill
              className="object-cover object-top"
              sizes="(max-width: 1024px) 100vw, 40vw"
              priority
            />
          </div>
          <div className="space-y-4 p-6">
            <div>
              <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                Founder
              </div>
              <h2 className="mt-1 font-display text-3xl tracking-wide">Mayank Tyagi</h2>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              UC Berkeley student studying data science and computer science. I love playing
              sports and working with sports — especially basketball and football — and building
              tools that turn game data into clear, usable forecasts.
            </p>
            <div className="space-y-2 text-sm">
              <a
                href="mailto:tyagimayank510@gmail.com"
                className="flex items-center gap-2 text-foreground hover:text-court"
              >
                <Mail className="size-4 text-court" />
                tyagimayank510@gmail.com
              </a>
              <Link
                href="https://linkedin.com/in/mayank-tyagi13"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 text-foreground hover:text-court"
              >
                <ExternalLink className="size-4 text-court" />
                linkedin.com/in/mayank-tyagi13
              </Link>
            </div>
          </div>
        </article>

        <div className="glass-panel rounded-3xl p-6 sm:p-8">
          <h3 className="font-display text-2xl tracking-wide">Send a message</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            This opens your email client with the message addressed to Mayank.
          </p>
          <div className="mt-6">
            <ContactForm />
          </div>
        </div>
      </div>
    </div>
  );
}
