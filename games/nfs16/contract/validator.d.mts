import type { ValidateFunction } from "ajv";

export function validator(name: string, directory?: string): ValidateFunction;
