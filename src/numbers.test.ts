import {it,expect} from "vitest";
import {dollars} from "./Numbers";
it("keeps zero distinct from missing fiscal data",()=>{expect(dollars(0)).toBe("$0");expect(dollars(null)).toBe("…")});