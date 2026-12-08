import { Suspense } from "react";
import { BoardSkeleton } from "@/components/Skeletons";
import { CrewStandings } from "./crew-standings";

export default function StandingsPage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <Suspense fallback={<BoardSkeleton />}>
        <CrewStandings searchParams={searchParams} />
      </Suspense>
    </>
  );
}
