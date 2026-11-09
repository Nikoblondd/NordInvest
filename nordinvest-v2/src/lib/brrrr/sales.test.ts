import { describe, expect, it } from "vitest";
import { BS_TYPES, homeTypeOf } from "./sales";

describe("Boligsiden types", () => {
  it("reads both the spaced and the camelCase form", () => {
    expect(homeTypeOf("terraced house")).toBe("raekkehus");
    expect(homeTypeOf("terraced")).toBe("raekkehus");
    expect(homeTypeOf("villa apartment")).toBe("lejlighed");
    expect(homeTypeOf("holiday house")).toBe("fritidshus");
    expect(homeTypeOf("condo")).toBe("lejlighed");
    expect(homeTypeOf("villa")).toBe("hus");
  });
  it("asks the API with the values it accepts", () => {
    expect(BS_TYPES.raekkehus).toBe("terraced house");
    expect(BS_TYPES.fritidshus).toBe("holiday house");
  });
});
