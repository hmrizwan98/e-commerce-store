"use client";

import React, { useState } from "react";
import Label from "@/components/Label/Label";
import Input from "@/shared/Input/Input";
import Textarea from "@/shared/Textarea/Textarea";
import ButtonPrimary from "@/shared/Button/ButtonPrimary";
import { submitContactForm } from "./actions";

export interface ContactFormProps {
  /** Enquiry forms (catalogue product page): added at the top of the message, e.g.
   * "Enquiry about: CAT 320 (https://...)" so the store knows which product it is about. */
  subjectLine?: string;
  /** Show an optional phone field; the number is added to the message (no schema change). */
  withPhone?: boolean;
  submitLabel?: string;
}

const ContactForm: React.FC<ContactFormProps> = ({ subjectLine, withPhone = false, submitLabel = "Send Message" }) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);
    try {
      const fullMessage = [subjectLine, withPhone && phone.trim() ? `Phone: ${phone.trim()}` : "", message].filter(Boolean).join("\n\n");
      const res = await submitContactForm({ name, email, message: fullMessage });
      setResult(res);
      if (res.ok) {
        setName("");
        setEmail("");
        setPhone("");
        setMessage("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="grid grid-cols-1 gap-6" onSubmit={handleSubmit}>
      <label className="block">
        <Label>Full name</Label>
        <Input
          placeholder="Example Doe"
          type="text"
          className="mt-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </label>
      <label className="block">
        <Label>Email address</Label>
        <Input
          type="email"
          placeholder="example@example.com"
          className="mt-1"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      {withPhone && (
        <label className="block">
          <Label>Phone (optional)</Label>
          <Input type="tel" className="mt-1" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} autoComplete="tel" />
        </label>
      )}
      <label className="block">
        <Label>Message</Label>
        <Textarea
          className="mt-1"
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
        />
      </label>
      {result && (
        <p className={`text-sm ${result.ok ? "text-green-600" : "text-red-600"}`}>{result.message}</p>
      )}
      <div>
        <ButtonPrimary type="submit" disabled={submitting}>
          {submitting ? "Sending…" : submitLabel}
        </ButtonPrimary>
      </div>
    </form>
  );
};

export default ContactForm;
