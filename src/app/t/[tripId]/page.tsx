import { SplitWisdomTrip } from "@/components/SplitWisdomTrip";

type PageProps = {
  params: Promise<{ tripId: string }>;
};

export default async function SplitWisdomTripPage({ params }: PageProps) {
  const { tripId } = await params;
  return <SplitWisdomTrip tripId={tripId} />;
}
