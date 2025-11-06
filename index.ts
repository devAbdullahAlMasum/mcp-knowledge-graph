#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { createClient, Client } from '@libsql/client';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import minimist from 'minimist';

// Load environment variables
dotenv.config();

// Parse command line arguments
const argv = minimist(process.argv.slice(2));

// Database configuration
const TURSO_DATABASE_URL = process.env.TURSO_DATABASE_URL;
const TURSO_AUTH_TOKEN = process.env.TURSO_AUTH_TOKEN;
const USER_API_PORT = parseInt(process.env.USER_API_PORT || '3001');
const USER_API_SECRET = process.env.USER_API_SECRET || 'default-secret-change-me';

if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN) {
  console.error('Error: TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be set in environment variables');
  process.exit(1);
}

// Initialize Turso client
const db = createClient({
  url: TURSO_DATABASE_URL,
  authToken: TURSO_AUTH_TOKEN,
});

// Database interfaces
interface User {
  id: string;
  username: string;
  created_at: string;
}

interface Entity {
  id: string;
  user_id: string;
  context: string;
  name: string;
  entity_type: string;
  created_at: string;
}

interface Observation {
  id: string;
  entity_id: string;
  content: string;
  created_at: string;
}

interface Relation {
  id: string;
  user_id: string;
  context: string;
  from_entity: string;
  to_entity: string;
  relation_type: string;
  created_at: string;
}

interface KnowledgeGraph {
  entities: Array<Entity & { observations: string[] }>;
  relations: Relation[];
}

// Database initialization
async function initializeDatabase() {
  try {
    // Create users table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create entities table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        context TEXT NOT NULL DEFAULT 'default',
        name TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
        UNIQUE(user_id, context, name)
      )
    `);

    // Create observations table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
      )
    `);

    // Create relations table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS relations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        context TEXT NOT NULL DEFAULT 'default',
        from_entity TEXT NOT NULL,
        to_entity TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
        UNIQUE(user_id, context, from_entity, to_entity, relation_type)
      )
    `);

    // Create indexes for better performance
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_entities_user_context ON entities (user_id, context)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations (entity_id)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_relations_user_context ON relations (user_id, context)`);

    console.error('Database initialized successfully');
  } catch (error) {
    console.error('Failed to initialize database:', error);
    process.exit(1);
  }
}

// Utility function to generate UUIDs
function generateId(): string {
  return 'id_' + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
}

// Knowledge Graph Manager class
class KnowledgeGraphManager {
  private db: Client;

  constructor(database: Client) {
    this.db = database;
  }

  async createUser(username: string): Promise<User> {
    const id = generateId();
    const result = await this.db.execute({
      sql: 'INSERT INTO users (id, username) VALUES (?, ?)',
      args: [id, username]
    });
    
    const user = await this.db.execute({
      sql: 'SELECT * FROM users WHERE id = ?',
      args: [id]
    });
    
    return user.rows[0] as any;
  }

  async getUser(userId: string): Promise<User | null> {
    const result = await this.db.execute({
      sql: 'SELECT * FROM users WHERE id = ?',
      args: [userId]
    });
    
    return result.rows[0] as any || null;
  }

  async listUsers(): Promise<User[]> {
    const result = await this.db.execute('SELECT * FROM users ORDER BY created_at DESC');
    return result.rows as any[];
  }

  async createEntities(userId: string, entities: Array<{name: string, entityType: string, observations: string[]}>, context: string = 'default'): Promise<Array<{name: string, entityType: string, observations: string[]}>> {
    const newEntities = [];
    
    for (const entity of entities) {
      try {
        const entityId = generateId();
        
        // Insert entity
        await this.db.execute({
          sql: 'INSERT INTO entities (id, user_id, context, name, entity_type) VALUES (?, ?, ?, ?, ?)',
          args: [entityId, userId, context, entity.name, entity.entityType]
        });

        // Insert observations
        for (const observation of entity.observations) {
          const obsId = generateId();
          await this.db.execute({
            sql: 'INSERT INTO observations (id, entity_id, content) VALUES (?, ?, ?)',
            args: [obsId, entityId, observation]
          });
        }

        newEntities.push(entity);
      } catch (error: any) {
        // Skip if entity already exists (UNIQUE constraint violation)
        if (!error.message?.includes('UNIQUE constraint failed')) {
          throw error;
        }
      }
    }

    return newEntities;
  }

  async createRelations(userId: string, relations: Array<{from: string, to: string, relationType: string}>, context: string = 'default'): Promise<Array<{from: string, to: string, relationType: string}>> {
    const newRelations = [];
    
    for (const relation of relations) {
      try {
        const relationId = generateId();
        
        await this.db.execute({
          sql: 'INSERT INTO relations (id, user_id, context, from_entity, to_entity, relation_type) VALUES (?, ?, ?, ?, ?, ?)',
          args: [relationId, userId, context, relation.from, relation.to, relation.relationType]
        });

        newRelations.push(relation);
      } catch (error: any) {
        // Skip if relation already exists (UNIQUE constraint violation)
        if (!error.message?.includes('UNIQUE constraint failed')) {
          throw error;
        }
      }
    }

    return newRelations;
  }

  async addObservations(userId: string, observations: Array<{entityName: string, contents: string[]}>, context: string = 'default'): Promise<Array<{entityName: string, addedObservations: string[]}>> {
    const results = [];
    
    for (const obs of observations) {
      // Find the entity
      const entityResult = await this.db.execute({
        sql: 'SELECT id FROM entities WHERE user_id = ? AND context = ? AND name = ?',
        args: [userId, context, obs.entityName]
      });

      if (entityResult.rows.length === 0) {
        throw new Error(`Entity with name ${obs.entityName} not found`);
      }

      const entityId = entityResult.rows[0]?.id as string;
      const addedObservations = [];

      // Check which observations are new
      for (const content of obs.contents) {
        const existingObs = await this.db.execute({
          sql: 'SELECT id FROM observations WHERE entity_id = ? AND content = ?',
          args: [entityId, content]
        });

        if (existingObs.rows.length === 0) {
          const obsId = generateId();
          await this.db.execute({
            sql: 'INSERT INTO observations (id, entity_id, content) VALUES (?, ?, ?)',
            args: [obsId, entityId, content]
          });
          addedObservations.push(content);
        }
      }

      results.push({ entityName: obs.entityName, addedObservations });
    }

    return results;
  }

  async deleteEntities(userId: string, entityNames: string[], context: string = 'default'): Promise<void> {
    for (const name of entityNames) {
      await this.db.execute({
        sql: 'DELETE FROM entities WHERE user_id = ? AND context = ? AND name = ?',
        args: [userId, context, name]
      });
    }
  }

  async deleteObservations(userId: string, deletions: Array<{entityName: string, observations: string[]}>, context: string = 'default'): Promise<void> {
    for (const deletion of deletions) {
      const entityResult = await this.db.execute({
        sql: 'SELECT id FROM entities WHERE user_id = ? AND context = ? AND name = ?',
        args: [userId, context, deletion.entityName]
      });

      if (entityResult.rows.length > 0) {
        const entityId = entityResult.rows[0]?.id as string;
        
        for (const observation of deletion.observations) {
          await this.db.execute({
            sql: 'DELETE FROM observations WHERE entity_id = ? AND content = ?',
            args: [entityId, observation]
          });
        }
      }
    }
  }

  async deleteRelations(userId: string, relations: Array<{from: string, to: string, relationType: string}>, context: string = 'default'): Promise<void> {
    for (const relation of relations) {
      await this.db.execute({
        sql: 'DELETE FROM relations WHERE user_id = ? AND context = ? AND from_entity = ? AND to_entity = ? AND relation_type = ?',
        args: [userId, context, relation.from, relation.to, relation.relationType]
      });
    }
  }

  async readGraph(userId: string, context: string = 'default'): Promise<KnowledgeGraph> {
    // Get entities with their observations
    const entitiesResult = await this.db.execute({
      sql: `
        SELECT e.*, GROUP_CONCAT(o.content, '|||') as observations
        FROM entities e
        LEFT JOIN observations o ON e.id = o.entity_id
        WHERE e.user_id = ? AND e.context = ?
        GROUP BY e.id
        ORDER BY e.created_at
      `,
      args: [userId, context]
    });

    const entities = entitiesResult.rows.map((row: any) => ({
      id: row.id,
      user_id: row.user_id,
      context: row.context,
      name: row.name,
      entity_type: row.entity_type,
      created_at: row.created_at,
      observations: row.observations ? row.observations.split('|||').filter((obs: string) => obs.trim()) : []
    }));

    // Get relations
    const relationsResult = await this.db.execute({
      sql: 'SELECT * FROM relations WHERE user_id = ? AND context = ? ORDER BY created_at',
      args: [userId, context]
    });

    const relations = relationsResult.rows as any[];

    return { entities, relations };
  }

  async searchNodes(userId: string, query: string, context: string = 'default'): Promise<KnowledgeGraph> {
    const searchTerm = `%${query.toLowerCase()}%`;
    
    // Search entities and observations
    const entitiesResult = await this.db.execute({
      sql: `
        SELECT DISTINCT e.*, GROUP_CONCAT(o.content, '|||') as observations
        FROM entities e
        LEFT JOIN observations o ON e.id = o.entity_id
        WHERE e.user_id = ? AND e.context = ? AND (
          LOWER(e.name) LIKE ? OR 
          LOWER(e.entity_type) LIKE ? OR
          EXISTS (
            SELECT 1 FROM observations o2 
            WHERE o2.entity_id = e.id AND LOWER(o2.content) LIKE ?
          )
        )
        GROUP BY e.id
        ORDER BY e.created_at
      `,
      args: [userId, context, searchTerm, searchTerm, searchTerm]
    });

    const entities = entitiesResult.rows.map((row: any) => ({
      id: row.id,
      user_id: row.user_id,
      context: row.context,
      name: row.name,
      entity_type: row.entity_type,
      created_at: row.created_at,
      observations: row.observations ? row.observations.split('|||').filter((obs: string) => obs.trim()) : []
    }));

    // Get relations between found entities
    const entityNames = entities.map(e => e.name);
    if (entityNames.length === 0) {
      return { entities: [], relations: [] };
    }

    const placeholders = entityNames.map(() => '?').join(',');
    const relationsResult = await this.db.execute({
      sql: `SELECT * FROM relations WHERE user_id = ? AND context = ? AND from_entity IN (${placeholders}) AND to_entity IN (${placeholders}) ORDER BY created_at`,
      args: [userId, context, ...entityNames, ...entityNames]
    });

    const relations = relationsResult.rows as any[];

    return { entities, relations };
  }

  async openNodes(userId: string, names: string[], context: string = 'default'): Promise<KnowledgeGraph> {
    if (names.length === 0) {
      return { entities: [], relations: [] };
    }

    const placeholders = names.map(() => '?').join(',');
    
    // Get specific entities with their observations
    const entitiesResult = await this.db.execute({
      sql: `
        SELECT e.*, GROUP_CONCAT(o.content, '|||') as observations
        FROM entities e
        LEFT JOIN observations o ON e.id = o.entity_id
        WHERE e.user_id = ? AND e.context = ? AND e.name IN (${placeholders})
        GROUP BY e.id
        ORDER BY e.created_at
      `,
      args: [userId, context, ...names]
    });

    const entities = entitiesResult.rows.map((row: any) => ({
      id: row.id,
      user_id: row.user_id,
      context: row.context,
      name: row.name,
      entity_type: row.entity_type,
      created_at: row.created_at,
      observations: row.observations ? row.observations.split('|||').filter((obs: string) => obs.trim()) : []
    }));

    // Get relations between these entities
    const relationsResult = await this.db.execute({
      sql: `SELECT * FROM relations WHERE user_id = ? AND context = ? AND from_entity IN (${placeholders}) AND to_entity IN (${placeholders}) ORDER BY created_at`,
      args: [userId, context, ...names, ...names]
    });

    const relations = relationsResult.rows as any[];

    return { entities, relations };
  }

  async listContexts(userId: string): Promise<string[]> {
    const result = await this.db.execute({
      sql: 'SELECT DISTINCT context FROM entities WHERE user_id = ? ORDER BY context',
      args: [userId]
    });
    
    return result.rows.map((row: any) => row.context);
  }
}

// Initialize the knowledge graph manager
const knowledgeGraphManager = new KnowledgeGraphManager(db);

// User Management REST API
const app = express();
app.use(cors());
app.use(express.json());

// Middleware to check API secret
const checkApiSecret = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const providedSecret = req.headers['x-api-secret'] || req.body.secret || req.query.secret;
  if (providedSecret !== USER_API_SECRET) {
    return res.status(401).json({ error: 'Invalid API secret' });
  }
  next();
};

// Create a new user
app.post('/users', checkApiSecret, async (req, res) => {
  try {
    const { username } = req.body;
    if (!username) {
      return res.status(400).json({ error: 'Username is required' });
    }
    
    const user = await knowledgeGraphManager.createUser(username);
    res.json({ success: true, user });
  } catch (error: any) {
    if (error.message?.includes('UNIQUE constraint failed')) {
      res.status(409).json({ error: 'Username already exists' });
    } else {
      res.status(500).json({ error: error.message });
    }
  }
});

// List all users
app.get('/users', checkApiSecret, async (req, res) => {
  try {
    const users = await knowledgeGraphManager.listUsers();
    res.json({ success: true, users });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Get a specific user
app.get('/users/:userId', checkApiSecret, async (req, res) => {
  try {
    const user = await knowledgeGraphManager.getUser(req.params.userId!);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ success: true, user });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// MCP Server setup
const server = new Server({
  name: "mcp-knowledge-graph",
  version: "2.0.0",
}, {
  capabilities: {
    tools: {},
  },
});

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "aim_create_entities",
        description: `Create multiple new entities in the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to modify.

CONTEXT SYSTEM: Use the 'context' parameter to organize information into separate knowledge graphs:
- 'default' (or omit): General information
- 'work': Professional/work-related information  
- 'personal': Private/personal information
- 'health': Medical/health information
- Any other descriptive name: Creates new context automatically

USER ISOLATION: Each user has completely separate knowledge graphs. Data is never shared between users.

EXAMPLES:
- Default context: aim_create_entities({user_id: "user123", entities: [{name: "John", entityType: "person", observations: ["Met at conference"]}]})
- Work context: aim_create_entities({user_id: "user123", context: "work", entities: [{name: "Q4_Project", entityType: "project", observations: ["Due December 2024"]}]})`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to modify."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'. Use descriptive names like 'work', 'personal', 'health', etc."
            },
            entities: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string", description: "The name of the entity" },
                  entityType: { type: "string", description: "The type of the entity" },
                  observations: {
                    type: "array",
                    items: { type: "string" },
                    description: "An array of observation contents associated with the entity"
                  },
                },
                required: ["name", "entityType", "observations"],
              },
            },
          },
          required: ["user_id", "entities"],
        },
      },
      {
        name: "aim_create_relations",
        description: `Create relationships between entities in the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to modify.

CONTEXT SYSTEM: Relations are stored within specific contexts. Entities must exist in the same context.

EXAMPLES:
- Default context: aim_create_relations({user_id: "user123", relations: [{from: "John", to: "Company_X", relationType: "works_at"}]})
- Work context: aim_create_relations({user_id: "user123", context: "work", relations: [{from: "Project_A", to: "Team_Alpha", relationType: "assigned_to"}]})`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to modify."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
            relations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  from: { type: "string", description: "The name of the source entity" },
                  to: { type: "string", description: "The name of the target entity" },
                  relationType: { type: "string", description: "The type of relationship" },
                },
                required: ["from", "to", "relationType"],
              },
            },
          },
          required: ["user_id", "relations"],
        },
      },
      {
        name: "aim_add_observations",
        description: `Add new observations to existing entities in the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to modify.

EXAMPLES:
- aim_add_observations({user_id: "user123", observations: [{entityName: "John", contents: ["Likes coffee", "Speaks French"]}]})`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to modify."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
            observations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  entityName: { type: "string", description: "The name of the entity to add observations to" },
                  contents: {
                    type: "array",
                    items: { type: "string" },
                    description: "An array of new observation contents"
                  },
                },
                required: ["entityName", "contents"],
              },
            },
          },
          required: ["user_id", "observations"],
        },
      },
      {
        name: "aim_delete_entities",
        description: `Delete entities and their associated data from the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to modify.`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to modify."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
            entityNames: {
              type: "array",
              items: { type: "string" },
              description: "An array of entity names to delete",
            },
          },
          required: ["user_id", "entityNames"],
        },
      },
      {
        name: "aim_delete_observations",
        description: `Delete specific observations from entities in the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to modify.`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to modify."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
            deletions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  entityName: { type: "string", description: "The name of the entity" },
                  observations: {
                    type: "array",
                    items: { type: "string" },
                    description: "An array of observation contents to delete"
                  },
                },
                required: ["entityName", "observations"],
              },
            },
          },
          required: ["user_id", "deletions"],
        },
      },
      {
        name: "aim_delete_relations",
        description: `Delete specific relations from the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to modify.`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to modify."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
            relations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  from: { type: "string", description: "The name of the source entity" },
                  to: { type: "string", description: "The name of the target entity" },
                  relationType: { type: "string", description: "The type of relationship" },
                },
                required: ["from", "to", "relationType"],
              },
            },
          },
          required: ["user_id", "relations"],
        },
      },
      {
        name: "aim_read_graph",
        description: `Read the entire knowledge graph for a specific user and context.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to read.

EXAMPLES:
- Read default context: aim_read_graph({user_id: "user123"})
- Read work context: aim_read_graph({user_id: "user123", context: "work"})`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to read."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
          },
          required: ["user_id"],
        },
      },
      {
        name: "aim_search_nodes",
        description: `Search for entities and relations in the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to search.

EXAMPLES:
- Search in default context: aim_search_nodes({user_id: "user123", query: "project"})
- Search in work context: aim_search_nodes({user_id: "user123", context: "work", query: "meeting"})`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to search."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
            query: {
              type: "string",
              description: "Search query to find matching entities and relations",
            },
          },
          required: ["user_id", "query"],
        },
      },
      {
        name: "aim_open_nodes",
        description: `Retrieve specific entities by name from the knowledge graph for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's knowledge graph to query.

EXAMPLES:
- Open entities in default context: aim_open_nodes({user_id: "user123", names: ["John", "Company_X"]})`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose knowledge graph to query."
            },
            context: {
              type: "string",
              description: "Optional context/database name. Defaults to 'default'."
            },
            names: {
              type: "array",
              items: { type: "string" },
              description: "An array of entity names to retrieve",
            },
          },
          required: ["user_id", "names"],
        },
      },
      {
        name: "aim_list_contexts",
        description: `List all available contexts/databases for a specific user.

IMPORTANT: This tool now requires a user_id parameter to identify which user's contexts to list.

EXAMPLES:
- aim_list_contexts({user_id: "user123"})`,
        inputSchema: {
          type: "object",
          properties: {
            user_id: {
              type: "string",
              description: "Required. The ID of the user whose contexts to list."
            },
          },
          required: ["user_id"],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (!args) {
    throw new Error(`No arguments provided for tool: ${name}`);
  }

  // Validate user_id is provided for all tools
  if (!args.user_id) {
    throw new Error(`user_id is required for tool: ${name}`);
  }

  // Verify user exists
  const user = await knowledgeGraphManager.getUser(args.user_id as string);
  if (!user) {
    throw new Error(`User with ID ${args.user_id} not found`);
  }

  const context = (args.context as string) || 'default';

  switch (name) {
    case "aim_create_entities":
      return { 
        content: [{ 
          type: "text", 
          text: JSON.stringify(
            await knowledgeGraphManager.createEntities(
              args.user_id as string, 
              args.entities as any[], 
              context
            ), 
            null, 
            2
          ) 
        }] 
      };

    case "aim_create_relations":
      return { 
        content: [{ 
          type: "text", 
          text: JSON.stringify(
            await knowledgeGraphManager.createRelations(
              args.user_id as string, 
              args.relations as any[], 
              context
            ), 
            null, 
            2
          ) 
        }] 
      };

    case "aim_add_observations":
      return { 
        content: [{ 
          type: "text", 
          text: JSON.stringify(
            await knowledgeGraphManager.addObservations(
              args.user_id as string, 
              args.observations as any[], 
              context
            ), 
            null, 
            2
          ) 
        }] 
      };

    case "aim_delete_entities":
      await knowledgeGraphManager.deleteEntities(
        args.user_id as string, 
        args.entityNames as string[], 
        context
      );
      return { content: [{ type: "text", text: "Entities deleted successfully" }] };

    case "aim_delete_observations":
      await knowledgeGraphManager.deleteObservations(
        args.user_id as string, 
        args.deletions as any[], 
        context
      );
      return { content: [{ type: "text", text: "Observations deleted successfully" }] };

    case "aim_delete_relations":
      await knowledgeGraphManager.deleteRelations(
        args.user_id as string, 
        args.relations as any[], 
        context
      );
      return { content: [{ type: "text", text: "Relations deleted successfully" }] };

    case "aim_read_graph":
      return { 
        content: [{ 
          type: "text", 
          text: JSON.stringify(
            await knowledgeGraphManager.readGraph(
              args.user_id as string, 
              context
            ), 
            null, 
            2
          ) 
        }] 
      };

    case "aim_search_nodes":
      return { 
        content: [{ 
          type: "text", 
          text: JSON.stringify(
            await knowledgeGraphManager.searchNodes(
              args.user_id as string, 
              args.query as string, 
              context
            ), 
            null, 
            2
          ) 
        }] 
      };

    case "aim_open_nodes":
      return { 
        content: [{ 
          type: "text", 
          text: JSON.stringify(
            await knowledgeGraphManager.openNodes(
              args.user_id as string, 
              args.names as string[], 
              context
            ), 
            null, 
            2
          ) 
        }] 
      };

    case "aim_list_contexts":
      return { 
        content: [{ 
          type: "text", 
          text: JSON.stringify(
            await knowledgeGraphManager.listContexts(args.user_id as string), 
            null, 
            2
          ) 
        }] 
      };

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

async function main() {
  // Initialize database
  await initializeDatabase();

  // Start user management API server
  const apiServer = app.listen(USER_API_PORT, '0.0.0.0', () => {
    console.error(`User Management API running on port ${USER_API_PORT}`);
    console.error(`API Secret: ${USER_API_SECRET}`);
    console.error('');
    console.error('API Endpoints:');
    console.error(`  POST http://localhost:${USER_API_PORT}/users - Create user`);
    console.error(`  GET  http://localhost:${USER_API_PORT}/users - List users`);
    console.error(`  GET  http://localhost:${USER_API_PORT}/users/:id - Get user`);
    console.error(`  GET  http://localhost:${USER_API_PORT}/health - Health check`);
    console.error('');
    console.error('Include X-API-Secret header with requests');
  });

  // Start MCP server
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Knowledge Graph MCP Server running on stdio");

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.error('Shutting down...');
    apiServer.close(() => {
      process.exit(0);
    });
  });
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});