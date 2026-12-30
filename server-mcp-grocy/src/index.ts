import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import axios from "axios";
import { z } from "zod";

// --- Configuration ---
const GROCY_URL = process.env.GROCY_BASE_URL || "http://grocy/api";
const GROCY_API_KEY = process.env.GROCY_API_KEY || "";

const grocyApi = axios.create({
  baseURL: GROCY_URL,
  headers: { "GROCY-API-KEY": GROCY_API_KEY },
});

// --- Type Definitions ---
interface ToolHandler<T extends z.ZodTypeAny> {
  description: string;
  schema: T;
  handler: (args: z.infer<T>) => Promise<{ content: { type: "text"; text: string }[] }>;
}

// --- MCP Server Setup ---
const server = new Server(
  {
    name: "grocy-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// --- Tool Definitions ---
const TOOLS: Record<string, ToolHandler<any>> = {
  search_products: {
    description: "Cerca prodotti nel catalogo Grocy per nome.",
    schema: z.object({
      query: z.string(),
    }),
    handler: async ({ query }) => {
      const { data } = await grocyApi.get(`/products?filter=${encodeURIComponent(query)}`);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    },
  },
  create_product: {
    description: "Crea un nuovo prodotto nel catalogo di Grocy.",
    schema: z.object({
      name: z.string(),
      category_id: z.number().optional(),
    }),
    handler: async ({ name, category_id }) => {
      const { data } = await grocyApi.post("/products", { name, category_id });
      return { content: [{ type: "text", text: `Prodotto '${name}' creato. ID: ${data.id}` }] };
    },
  },
  get_stock_level: {
    description: "Restituisce la quantità attuale di un prodotto.",
    schema: z.object({
      product_id: z.number(),
    }),
    handler: async ({ product_id }) => {
      const { data } = await grocyApi.get(`/stock/${product_id}`);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    },
  },
  get_expiring_soon: {
    description: "Elenca i prodotti che scadranno entro N giorni.",
    schema: z.object({
      days: z.number().optional().default(7),
    }),
    handler: async ({ days = 7 }) => {
      const { data: stock } = await grocyApi.get("/stock");
      const now = new Date();
      const limit = new Date();
      limit.setDate(now.getDate() + days);
      const expiring = stock.filter((item: any) => {
        if (!item.best_before_date) return false;
        const expiry = new Date(item.best_before_date);
        return expiry >= now && expiry <= limit;
      });
      return { content: [{ type: "text", text: JSON.stringify(expiring, null, 2) }] };
    },
  },
  get_shopping_list: {
    description: "Recupera la lista della spesa.",
    schema: z.object({}),
    handler: async () => {
      const { data } = await grocyApi.get("/shopping-list");
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    },
  },
  add_to_shopping_list: {
    description: "Aggiunge un prodotto alla lista della spesa.",
    schema: z.object({
      product_id: z.number(),
      amount: z.number().optional(),
    }),
    handler: async ({ product_id, amount }) => {
      await grocyApi.post("/shopping-list", { product_id, amount });
      return { content: [{ type: "text", text: `Prodotto ${product_id} aggiunto alla spesa.` }] };
    },
  },
  search_recipes: {
    description: "Cerca ricette in Grocy.",
    schema: z.object({
      query: z.string(),
    }),
    handler: async ({ query }) => {
      const { data } = await grocyApi.get(`/recipes?filter=${encodeURIComponent(query)}`);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    },
  },
  get_recipe_details: {
    description: "Recupera i dettagli di una ricetta.",
    schema: z.object({
      recipe_id: z.number(),
    }),
    handler: async ({ recipe_id }) => {
      const { data } = await grocyApi.get(`/recipes/${recipe_id}`);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    },
  },
  import_recipe_from_url: {
    description: "Recupera l'HTML di una ricetta da URL per l'analisi dell'agente.",
    schema: z.object({
      url: z.string().url(),
    }),
    handler: async ({ url }) => {
      const { data: html } = await axios.get(url);
      return {
        content: [
          { type: "text", text: `HTML recuperato da ${url}. Analizzalo per mappare ingredienti e istruzioni.` },
          { type: "text", text: html.substring(0, 10000) }
        ],
      };
    },
  },
  create_recipe: {
    description: "Crea una nuova ricetta in Grocy.",
    schema: z.object({
      name: z.string(),
      instructions: z.string(),
      ingredients: z.array(z.object({
        product_id: z.number(),
        amount: z.number(),
      })),
    }),
    handler: async ({ name, instructions, ingredients }) => {
      const { data } = await grocyApi.post("/recipes", { name, instructions, ingredients });
      return { content: [{ type: "text", text: `Ricetta '${name}' creata. ID: ${data.id}` }] };
    },
  },
};

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: Object.entries(TOOLS).map(([name, tool]) => ({
      name,
      description: tool.description,
      inputSchema: {
        type: "object",
        properties: tool.schema.shape,
        required: tool.schema.required,
      },
    })),
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const tool = TOOLS[name as keyof typeof TOOLS];
  if (!tool) throw new Error(`Tool ${name} not found`);

  try {
    const validatedArgs = tool.schema.parse(args);
    return await tool.handler(validatedArgs);
  } catch (e: any) {
    return {
      content: [{ type: "text", text: `Error in ${name}: ${e.message}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Grocy MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
