"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const subject = encodeURIComponent(`Prospect Lab inquiry from ${name || "visitor"}`);
    const body = encodeURIComponent(
      `Name: ${name}\nEmail: ${email}\n\n${message}`,
    );
    window.location.href = `mailto:tyagimayank510@gmail.com?subject=${subject}&body=${body}`;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">Your name</span>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-10 w-full rounded-lg border border-black/20 bg-white px-3 text-black placeholder:text-black/45"
          placeholder="Jordan Scout"
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">Your email</span>
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-10 w-full rounded-lg border border-black/20 bg-white px-3 text-black placeholder:text-black/45"
          placeholder="you@email.com"
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="text-muted-foreground">Message</span>
        <textarea
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={6}
          className="w-full rounded-lg border border-black/20 bg-white px-3 py-2 text-black placeholder:text-black/45"
          placeholder="Ask about a prospect, the model, or a collaboration idea…"
        />
      </label>
      <Button type="submit" className="rounded-full bg-court px-5 text-primary-foreground hover:bg-[#ffb423]">
        Send message
      </Button>
    </form>
  );
}
