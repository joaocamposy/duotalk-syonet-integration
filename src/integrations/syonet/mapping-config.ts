export const SYONET_MAPPINGS = {
  contactFormAliases: {
    'WHATSAPP 360': ['WHATSAPP'],
    // Lambda ms-inbox-webhooks-v2 envia canal "Duotalk" para leads de WhatsApp (DUOP-4177).
    DUOTALK: ['WHATSAPP'],
  } as Record<string, string[]>,
  contactFormFallbacks: [],
  eventTypeRules: [
    {
      // 'IA -' cobria os rótulos de intenção gerados pelo chatbot (ex.: "IA - Volvo") como
      // interesse em veículo novo. Desativado deliberadamente: não existe hoje uma regra de
      // negócio confirmada para esses rótulos, só um teste pontual. Ver
      // docs/integrations/syonet.md#tipos-de-evento-gerados-por-ia-intenção para reativar.
      sourceContains: ['DVNU', 'VEICULOS NOVOS', 'NOVOS' /* , 'IA -' */],
      targets: ['NOVOS WEB', 'NOVOS'],
    },
    {
      sourceContains: ['SEMINOV'],
      targets: ['SEMINOVOS WEB', 'SEMINOVOS'],
    },
    {
      sourceContains: ['VENDA DIRETA'],
      targets: ['VENDA DIRETA WEB', 'VENDA DIRETA'],
    },
  ],
  mediaAliases: {
    DUOTALK: ['DUOTALK'],
  } as Record<string, string[]>,
} as const;
