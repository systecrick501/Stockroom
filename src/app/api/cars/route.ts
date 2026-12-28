import { listCars } from "@/lib/car-stock";
import { route } from "@/lib/route";

export const GET = route("view", async () => ({ cars: await listCars() }));
