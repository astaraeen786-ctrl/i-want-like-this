import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveOwnerContact } from "@/hooks/useOwnerContact";
import { cn } from "@/lib/utils";
import { compressPaymentQr } from "@/services/paymentQr";
import { AlertCircle, ImageUp, Loader2, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";

const FIELD_CLASS =
  "h-11 rounded-xl glass-rim border-input bg-card/60 px-4 text-sm";

/**
 * Contact details are entered and saved only in the encrypted local vault.
 */
export function ContactForm({
  initialName,
  initialPhone,
  initialEmail,
  initialPaymentQrDataUrl,
}: {
  initialName: string;
  initialPhone: string;
  initialEmail: string;
  initialPaymentQrDataUrl: string;
}) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState(initialEmail);
  const [paymentQrDataUrl, setPaymentQrDataUrl] = useState(
    initialPaymentQrDataUrl,
  );
  const [qrError, setQrError] = useState<string | null>(null);
  const [isCompressingQr, setIsCompressingQr] = useState(false);
  const save = useSaveOwnerContact();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate({ name, phone, email, paymentQrDataUrl });
  };

  return (
    <form
      data-ocid="contact.form"
      onSubmit={onSubmit}
      className="space-y-4"
      noValidate
    >
      <div className="space-y-2">
        <Label
          htmlFor="owner-name"
          className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
        >
          Your name
        </Label>
        <Input
          id="owner-name"
          data-ocid="contact.name_input"
          type="text"
          autoComplete="name"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={FIELD_CLASS}
        />
      </div>

      <div className="space-y-2">
        <Label
          htmlFor="owner-phone"
          className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
        >
          Phone number
        </Label>
        <Input
          id="owner-phone"
          data-ocid="contact.phone_input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+977 98•• ••• •••"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          className={FIELD_CLASS}
        />
        <p className="text-xs text-muted-foreground">
          Used to prepare payment confirmations in WhatsApp.
        </p>
      </div>

      <div className="space-y-2">
        <Label
          htmlFor="owner-email"
          className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
        >
          Email address
        </Label>
        <Input
          id="owner-email"
          data-ocid="contact.email_input"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={FIELD_CLASS}
        />
      </div>

      <div className="space-y-2">
        <Label
          htmlFor="owner-payment-qr"
          className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
        >
          Payment QR image
        </Label>
        <Input
          id="owner-payment-qr"
          data-ocid="contact.payment_qr_input"
          type="file"
          accept="image/*"
          disabled={isCompressingQr}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setQrError(null);
            setIsCompressingQr(true);
            try {
              setPaymentQrDataUrl(await compressPaymentQr(file));
            } catch (cause) {
              setQrError(
                cause instanceof Error
                  ? cause.message
                  : "The payment QR image could not be processed.",
              );
            } finally {
              setIsCompressingQr(false);
            }
          }}
          className={FIELD_CLASS}
        />
        <p className="text-xs text-muted-foreground">
          Add an eSewa, Khalti, Fonepay, UPI, or Paytm QR. The image is resized
          and encrypted in this browser.
        </p>
        {paymentQrDataUrl && (
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-3">
            <img
              src={paymentQrDataUrl}
              alt="Your saved payment QR code"
              className="size-20 rounded-lg bg-white object-contain"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-ocid="contact.remove_payment_qr_button"
              onClick={() => setPaymentQrDataUrl("")}
              className="rounded-full"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Remove QR
            </Button>
          </div>
        )}
        {qrError && (
          <p role="alert" className="text-sm text-destructive">
            {qrError}
          </p>
        )}
      </div>

      {isCompressingQr && (
        <output
          data-ocid="contact.qr_compressing_state"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <ImageUp className="size-4 shrink-0" aria-hidden="true" />
          Compressing your QR image…
        </output>
      )}

      {save.isError && (
        <p
          data-ocid="contact.save_error"
          role="alert"
          className="flex items-center gap-2 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          {save.error.message}
        </p>
      )}

      <Button
        type="submit"
        data-ocid="contact.save_button"
        disabled={save.isPending || isCompressingQr}
        className={cn(
          "h-11 w-full rounded-full bg-primary-gradient text-primary-foreground shadow-subtle hover:shadow-lift press sm:w-auto sm:px-6",
        )}
      >
        {save.isPending && (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        )}
        Save details
      </Button>
    </form>
  );
}
