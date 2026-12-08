import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import PostulationForm from "@/components/judicial/PostulationForm";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = {
  robots: { index: false, follow: false },
};

const branches = {
  fiscalia: { id: "FISCALIA" as const },
  judicatura: { id: "JUDICATURA" as const },
};

export default async function PostulationPage({ params }: { params: { branch: string } }) {
  const branch = branches[params.branch.toLowerCase() as keyof typeof branches];
  if (!branch) notFound();
  const session = await getServerSession(authOptions);
  return <PostulationForm branch={branch.id} authenticated={Boolean(session?.user?.discordId)} />;
}
