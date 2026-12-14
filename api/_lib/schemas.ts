import { z, type ZodError } from 'zod';
import { CATEGORIES } from '../../shared/categories.js';
import { HttpError } from './errors.js';

export const passwordAuthSchema = z.object({
  mode: z.enum(['signin', 'signup']),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,30}$/, 'Username: 3–30 letters, numbers, dots, dashes or underscores'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(200),
  name: z.string().trim().min(1, 'Add your name').max(80).optional(),
  bank_name: z.string().trim().min(1, 'Add the name on your bank rows').max(80).optional(),
  invite_code: z.string().trim().min(1).max(20).optional(),
  family_name: z.string().trim().min(1).max(80).optional(),
}).superRefine((value, ctx) => {
  if (value.mode === 'signup' && !value.name) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: 'Add your name' });
  }
  if (value.mode === 'signup' && !value.bank_name) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['bank_name'], message: 'Add the name on your bank rows' });
  }
});

const labelList = z.array(z.string().trim().min(1).max(80)).max(12);

export const patchMeSchema = z.object({
  bank_names: labelList,
  upi_handles: labelList,
});

export const reviewAnswerSchema = z.object({
  choice: z.string().trim().min(1).max(80),
  make_rule: z.boolean().optional(),
});

export const patchTransactionSchema = z.object({
  category: z.enum(CATEGORIES),
  is_expense: z.boolean(),
  apply_to_payee: z.boolean().optional(),
});

export function zodHttpError(error: ZodError): HttpError {
  const issue = error.issues[0];
  const where = issue?.path.join('.') || 'body';
  return new HttpError(422, `${where}: ${issue?.message ?? 'invalid'}`);
}
