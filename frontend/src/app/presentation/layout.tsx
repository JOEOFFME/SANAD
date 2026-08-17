import type { Metadata } from "next";
import type { ReactNode } from "react";


export const metadata: Metadata = {
  title: "SANAD Industrie · Présentation minière",
  description:
    "Présentation du système opérationnel SANAD pour lignes de traitement minier.",
};

export default function PresentationLayout({ children }: { children: ReactNode }) {
  return children;
}
