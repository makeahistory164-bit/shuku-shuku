import { MAX_SEATS, SELF_SEAT } from "@/lib/scene/layout";

export interface SeatedPerson {
  userId: string;
  seat: number;
}

export interface Seating {
  seated: SeatedPerson[];
  overflowCount: number;
}

// 自分は決まった席に、他の人はIDの順に空いている席へ。誰かが抜けても席が変わりにくいようにする
export function assignSeats(workingUserIds: readonly string[], selfId: string | null): Seating {
  const others = workingUserIds.filter((id) => id !== selfId).sort();
  const selfWorking = selfId !== null && workingUserIds.includes(selfId);
  const seated: SeatedPerson[] = selfWorking ? [{ userId: selfId, seat: SELF_SEAT }] : [];
  const freeSeats = Array.from({ length: MAX_SEATS }, (_, index) => index).filter((seat) => seat !== SELF_SEAT);

  others.slice(0, freeSeats.length).forEach((userId, index) => {
    seated.push({ userId, seat: freeSeats[index] });
  });

  return { seated, overflowCount: Math.max(0, others.length - freeSeats.length) };
}
