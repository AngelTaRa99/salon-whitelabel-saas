import { describe, expect, it } from "vitest";

import { canManageAppointment } from "../permissions";

describe("canManageAppointment", () => {
  it("el dueño modifica cualquier cita", () => {
    expect(canManageAppointment({ isOwner: true, memberId: "o" }, "x")).toBe(true);
  });
  it("el staff solo las suyas", () => {
    expect(canManageAppointment({ isOwner: false, memberId: "s1" }, "s1")).toBe(true);
    expect(canManageAppointment({ isOwner: false, memberId: "s1" }, "s2")).toBe(false);
  });
});
