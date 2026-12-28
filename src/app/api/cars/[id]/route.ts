import { getCar, listCarLowStock, listCarStock, updateCarThreshold } from "@/lib/car-stock";
import { idParam, route } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export const GET = route("view", async ({ params }) => {
  const id = idParam(params);
  const car = await getCar(id);
  if (!car) throw new ValidationError("Car not found");
  return { car, stock: await listCarStock(id), low_stock: await listCarLowStock(id) };
});

export const PATCH = route("manage_taxonomy", ({ body, params }) => updateCarThreshold(idParam(params), body));
