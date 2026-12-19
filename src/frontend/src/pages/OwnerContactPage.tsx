import { PageContainer } from "@/components/PageContainer";
import { ContactForm } from "@/components/owner/ContactForm";
import { ContactEmpty, ContactStatus } from "@/components/owner/ContactStatus";
import { VerifyEmailPanel } from "@/components/owner/VerifyEmailPanel";
import { Skeleton } from "@/components/ui/skeleton";
import { useOwnerContact } from "@/hooks/useOwnerContact";

export default function OwnerContactPage() {
  const { data: contact, isLoading } = useOwnerContact();

  return (
    <PageContainer>
      <div data-ocid="contact.page" className="mx-auto w-full max-w-xl">
        <div className="glass animate-fade-rise-lg rounded-bubble p-6 sm:p-8">
          <header className="space-y-1">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              My details
            </h1>
            <p className="text-sm text-muted-foreground">
              Link your own phone and email so we can reach you.
            </p>
          </header>

          <div className="mt-6 space-y-6">
            {isLoading ? (
              <div
                data-ocid="contact.loading_state"
                className="space-y-4"
                aria-live="polite"
              >
                <Skeleton className="h-11 w-full rounded-xl" />
                <Skeleton className="h-11 w-full rounded-xl" />
                <Skeleton className="h-11 w-40 rounded-full" />
              </div>
            ) : (
              <>
                <ContactForm
                  initialPhone={contact?.phone ?? ""}
                  signInEmail={contact?.email ?? ""}
                  hasSignInEmail={contact?.hasSignInEmail ?? false}
                />

                {contact ? (
                  <>
                    <ContactStatus contact={contact} />
                    <VerifyEmailPanel contact={contact} />
                  </>
                ) : (
                  <ContactEmpty />
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
