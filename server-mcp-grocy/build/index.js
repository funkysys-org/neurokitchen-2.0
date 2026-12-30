import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, } from "@modelcontextprotocol/sdk/types.js";
import axios from "axios";
import { z } from "zod";
// --- Configuration ---
const GROCY_URL = process.env.GROCY_BASE_URL || "http://grocy/api";
const GROCY_API_KEY = process.env.GROCY_API_KEY || "";
const grocyApi = axios.create({
    baseURL: GROCY_URL,
    headers: { "GROCY-API-KEY": GROCY_API_KEY },
});
// --- MCP Server Setup ---
const server = new Server({
    name: "grocy-mcp-server",
    version: "1.0.0",
}, {
    capabilities: {
        tools: {},
    },
});
// --- Tool Definitions ---
const TOOLS = {
    // --- INVENTORY TOOLS ---
    search_products: {
        description: "Cerca prodotti nel catalogo Grocy per nome. Fondamentale per trovare l'ID di un prodotto prima di ogni altra operazione.",
        schema: z.object({
            query: z.string().describe("Il nome o parte del nome del prodotto da cercare"),
        }),
        handler: async ({ query }) => {
            const { data } = await grocyApi.get(`/products?filter=${encodeURIComponent(query)}`);
            return {
                content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            };
        },
    },
    create_product: {
        description: "Crea un nuovo prodotto nel catalogo di Grocy. Da usare quando search_products non restituisce risultati per un ingrediente necessario.",
        schema: z.object({
            name: z.string().describe("Nome del prodotto"),
            category_id: z.number().optional().describe("ID della categoria (opzionale)"),
        }),
        handler: async ({ name, category_id }) => {
            const { data } = await grocyApi.post("/products", { name, category_id });
            return {
                content: [{ type: "text", text: `Prodotto '${name}' creato con successo. ID: ${data.id}` }],
            };
        },
    },
    get_stock_level: {
        description: "Restituisce la quantità attuale e l'unità di misura di un prodotto specifico.",
        schema: z.object({
            product_id: z.number().describe("L'ID numerico del prodotto in Grocy"),
        }),
        handler: async ({ product_id }) => {
            const { data } = await grocyApi.get(`/stock/${product_id}`);
            return {
                content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            };
        },
    },
    get_expiring_soon: {
        description: "Elenca i prodotti che scadranno entro un certo numero di giorni.",
        schema: z.object({
            days: z.number().default(7).describe("Il numero di giorni per il controllo scadenze"),
        }),
        handler: async ({ days }) => {
            const { data: stock } = await grocyApi.get("/stock");
            const now = new Date();
            const limit = new Date();
            limit.setDate(now.getDate() + days);
            const expiring = stock.filter((item) => {
                if (!item.best_before_date)
                    return false;
                const expiry = new Date(item.best_before_date);
                return expiry >= now && expiry <= limit;
            });
            return {
                content: [{ type: "text", text: JSON.stringify(expiring, null, 2) }],
            };
        },
    },
    // --- SHOPPING LIST TOOLS ---
    get_shopping_list: {
        description: "Recupera gli articoli attualmente presenti nella lista della spesa.",
        schema: z.object({}),
        handler: async () => {
            const { data } = await grocyApi.get("/shopping-list");
            return {
                content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            };
        },
    },
    add_to_shopping_list: {
        description: "Aggiunge un prodotto alla lista della spesa.",
        schema: z.object({
            product_id: z.number().describe("L'ID del prodotto da aggiungere"),
            amount: z.number().optional().describe("La quantità da aggiungere"),
        }),
        handler: async ({ product_id, amount }) => {
            await grocyApi.post("/shopping-list", { product_id, amount });
            return {
                content: [{ type: "text", text: `Prodotto ${product_id} aggiunto con successo alla lista della spesa.` }],
            };
        },
    },
    // --- RECIPES TOOLS ---
    search_recipes: {
        description: "Cerca ricette esistenti nel database di Grocy.",
        schema: z.object({
            query: z.string().describe("Il nome della ricetta da cercare"),
        }),
        handler: async ({ query }) => {
            const { data } = await grocyApi.get(`/recipes?filter=${encodeURIComponent(query)}`);
            return {
                content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            };
        },
    },
    get_recipe_details: {
        description: "Recupera ingredienti e istruzioni di una ricetta specifica.",
        schema: z.object({
            recipe_id: z.number().describe("L'ID della ricetta"),
        }),
        handler: async ({ recipe_id }) => {
            const { data } = await grocyApi.get(`/recipes/${recipe_id}`);
            return {
                content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            };
        },
    },
    import_recipe_from_url: {
        description: "Importa una ricetta da un URL esterno. L'agente deve fornire l'URL e il server estrarrà i dati.",
        schema: z.object({
            url: z.string().url().describe("L'URL della pagina web contenente la ricetta"),
        }),
        handler: async ({ url }) => {
            try {
                const { data: html } = await axios.get(url);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Contenuto HTML recuperato da ${url}. L'agente Hermes ora processerà questo testo per mappare ingredienti e istruzioni e creare la ricetta in Grocy.`
                        },
                        {
                            type: "text",
                            text: html.substring(0, 10000)
                        }
                    ],
                };
            }
            catch (e) {
                return {
                    content: [{ type: "text", text: `Errore durante l'importazione dell'URL: ${e.message}` }],
                    isError: true,
                };
            }
        },
    },
    create_recipe: {
        description: "Crea una nuova ricetta in Grocy. Da usare dopo l'estrazione di una ricetta da URL.",
        schema: z.object({
            name: z.string(),
            instructions: z.string(),
            ingredients: z.array(z.object({
                product_id: z.number(),
                amount: z.number(),
            })),
        }),
        handler: async ({ name, instructions, ingredients }) => {
            const { data } = await grocyApi.post("/recipes", {
                name,
                instructions,
                ingredients,
            });
            return {
                content: [{ type: "text", text: `Ricetta '${name}' creata con successo. ID: ${data.id}` }],
            };
        },
    },
};
// --- MCP Request Handlers ---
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
    const tool = TOOLS[name];
    if (!tool) {
        throw new Error(`Tool ${name} non trovato`);
    }
    try {
        const validatedArgs = tool.schema.parse(args);
        return await tool.handler(validatedArgs);
    }
    catch (e) {
        return {
            content: [{ type: "text", text: `Errore durante l'esecuzione del tool ${name}: ${e.message}` }],
            isError: true,
        };
    }
});
// --- Start Server ---
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("Grocy MCP Server running on stdio");
}
main().catch((error) => {
    console.error("Fatal error in MCP server:", error);
    process.exit(1);
});
