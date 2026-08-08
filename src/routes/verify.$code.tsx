import { createFileRoute } from "@tanstack/react-router";
import { CertificateVerify } from "@/components/certificate-verify";

export const Route = createFileRoute("/verify/$code")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Verify certificate · NSS Portal" },
      { name: "description", content: "Confirm whether an NSS volunteer certificate is authentic using its verification code." },
      { property: "og:title", content: "Verify an NSS Certificate" },
      { property: "og:description", content: "Confirm whether an NSS volunteer certificate is authentic using its verification code." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VerifyPage,
});

function VerifyPage() {
  const { code } = Route.useParams();
  return <CertificateVerify initialCode={code} />;
}