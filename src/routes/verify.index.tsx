import { createFileRoute } from "@tanstack/react-router";
import { CertificateVerify } from "@/components/certificate-verify";

export const Route = createFileRoute("/verify/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Verify an NSS Certificate · NSS Portal" },
      { name: "description", content: "Check whether an NSS volunteer certificate is genuine by entering its verification code." },
      { property: "og:title", content: "Verify an NSS Certificate" },
      { property: "og:description", content: "Enter a certificate verification code to confirm an NSS certificate is authentic." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <CertificateVerify />,
});