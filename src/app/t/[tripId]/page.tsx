import { SquareUpTrip } from "@/components/SquareUpTrip";

type PageProps = {
  params: Promise<{ tripId: string }>;
};

export default async function SquareUpTripPage({ params }: PageProps) {
  const { tripId } = await params;
  return <SquareUpTrip tripId={tripId} />;
}
