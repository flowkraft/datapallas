// One state, on its own: the frame of its row on the page above. For development only, see there.
import { StateFrame } from "@/components/feels-just-right/StateFrame";

export default async function StatePage({ params }: { params: Promise<{ stateId: string }> }) {
  return <StateFrame stateId={(await params).stateId} />;
}
