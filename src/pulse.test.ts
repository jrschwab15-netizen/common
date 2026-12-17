import {it,expect} from "vitest";
import {visibleResults} from "./Pulse";
it("keeps results private through 49",()=>{expect(visibleResults(49)).toBe(false);expect(visibleResults(50)).toBe(true)});