export type DeliveryItem = {
  code: string;
  lineId: string;
  unitId: string | null;
  name: string;
  place: string;
  quantity: number;
};
export type Delivery = {
  scope: string;
  id: string;
  collectorId: string;
  status: "CONFIRMED" | "OUT";
  items: DeliveryItem[];
};
export type FieldTimer = { ends: string; now: string; left: string; done: string };
