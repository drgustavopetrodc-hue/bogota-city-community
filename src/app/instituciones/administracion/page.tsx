import ProtectedInstitutionPage from "@/components/ProtectedInstitutionPage";

export const dynamic = "force-dynamic";

export default function AdministracionPage() {
  return <ProtectedInstitutionPage panel="admin" />;
}
