import { z } from 'zod';
import { CATEGORIES, CREDENTIAL_TYPES, ENVIRONMENTS } from '@flicker/db/credentials';

/** A secret value: trimmed, 1–4096 characters, no line breaks. Never echoed back in validation messages. */
const secretValue = z.string().trim().min(1, 'Enter the credential value.').max(4096, 'The value is too long (max 4096 characters).').refine((v) => !/[\r\n]/.test(v), 'The value must be on one line.');

export const credentialCreateInput = z.object({
  provider: z.string().trim().max(60).nullable().optional().transform((v) => v || null),
  serviceName: z.string().trim().max(80).default(''),
  category: z.enum(CATEGORIES, { message: 'Choose a category.' }),
  type: z.enum(CREDENTIAL_TYPES, { message: 'Choose a credential type.' }),
  name: z.string().trim().min(1, 'Enter a credential name.').max(60),
  value: secretValue,
  environment: z.enum(ENVIRONMENTS, { message: 'Choose Test or Production.' }),
  description: z.string().trim().max(500).nullable().optional(),
});

export const credentialUpdateInput = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  serviceName: z.string().trim().min(1).max(80).optional(),
  category: z.enum(CATEGORIES).optional(),
});

export const credentialReplaceInput = z.object({ value: secretValue });
export const providerEnvironmentInput = z.object({ provider: z.string().trim().min(1).max(60), environment: z.enum(ENVIRONMENTS) });
export const providerSwitchInput = z.object({ provider: z.string().trim().min(1).max(60), enabled: z.boolean() });
export const testEmailInput = z.object({ to: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254) });
