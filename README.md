# MCP Knowledge Graph

**Multi-user persistent memory for AI models through a cloud-based knowledge graph.**

Store and retrieve information across conversations using entities, relations, and observations with full user isolation. Uses Turso (libsql) cloud database for reliable, scalable storage. Works with Claude Code/Desktop and any MCP-compatible AI platform.

## 🚀 What's New in v2.0

- **☁️ Cloud Storage**: Migrated from local files to Turso (libsql) cloud database
- **👥 Multi-User Support**: Complete user isolation with secure user management
- **🔐 User Management API**: REST API for creating and managing users
- **🌐 Scalable Architecture**: Cloud-based storage that scales with your needs
- **🔒 Secure by Design**: API key protection and user-based data isolation

## Why AIM?

AIM stands for **AI Memory** - the core concept of this knowledge graph system:

- **`aim_` tool prefixes**: Group related memory functions together in multi-tool setups
- **User-based isolation**: Each user has completely separate knowledge graphs
- **Context organization**: Organize memories by context (work, personal, health, etc.)

## Architecture Overview

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   MCP Client    │    │  MCP Knowledge   │    │  Turso Cloud    │
│   (Claude)      │◄──►│  Graph Server    │◄──►│   Database      │
│                 │    │                  │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                              │
                              ▼
                       ┌──────────────────┐
                       │ User Management  │
                       │   REST API       │
                       │  (Port 3001)     │
                       └──────────────────┘
```

## Quick Start

### 1. Set up Turso Database

1. Create a Turso account at [turso.tech](https://turso.tech)
2. Create a new database:
   ```bash
   turso db create mcp-knowledge-graph
   ```
3. Get your database URL and auth token:
   ```bash
   turso db show mcp-knowledge-graph
   turso db tokens create mcp-knowledge-graph
   ```

### 2. Configure Environment

Create a `.env` file in the project root:

```env
# Turso Database Configuration
TURSO_DATABASE_URL=libsql://your-database-name.turso.io
TURSO_AUTH_TOKEN=your-auth-token-here

# User Management API Configuration
USER_API_PORT=3001
USER_API_SECRET=your-secret-key-for-user-creation

# Optional: Enable debug logging
DEBUG=false
```

### 3. Install and Configure

```bash
npm install -g mcp-knowledge-graph
```

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "memory": {
      "command": "mcp-knowledge-graph",
      "env": {
        "TURSO_DATABASE_URL": "libsql://your-database-name.turso.io",
        "TURSO_AUTH_TOKEN": "your-auth-token-here",
        "USER_API_PORT": "3001",
        "USER_API_SECRET": "your-secret-key"
      }
    }
  }
}
```

### 4. Create Users

The system includes a REST API for user management. Create users using curl or any HTTP client:

```bash
# Create a new user
curl -X POST http://localhost:3001/users \
  -H "Content-Type: application/json" \
  -H "X-API-Secret: your-secret-key" \
  -d '{"username": "john_doe"}'

# Response:
{
  "success": true,
  "user": {
    "id": "id_abc123def456",
    "username": "john_doe",
    "created_at": "2024-01-01T12:00:00Z"
  }
}
```

### 5. Use with AI

Once users are created, AI models can use the knowledge graph with the user ID:

```json
// Store information for a user
aim_create_entities({
  user_id: "id_abc123def456",
  entities: [{
    name: "John_Smith",
    entityType: "person",
    observations: ["Met at conference", "Works at TechCorp"]
  }]
})

// Retrieve information
aim_read_graph({
  user_id: "id_abc123def456"
})
```

## User Management API

The system runs a REST API alongside the MCP server for user management:

### Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/users` | Create a new user |
| GET | `/users` | List all users |
| GET | `/users/:id` | Get specific user |
| GET | `/health` | Health check |

### Authentication

All endpoints require the `X-API-Secret` header with your configured secret:

```bash
curl -H "X-API-Secret: your-secret-key" http://localhost:3001/users
```

### Examples

```bash
# Create user
curl -X POST http://localhost:3001/users \
  -H "Content-Type: application/json" \
  -H "X-API-Secret: your-secret-key" \
  -d '{"username": "alice"}'

# List users
curl -H "X-API-Secret: your-secret-key" \
  http://localhost:3001/users

# Get specific user
curl -H "X-API-Secret: your-secret-key" \
  http://localhost:3001/users/id_abc123def456
```

## MCP Tools

All tools now require a `user_id` parameter for data isolation:

### Core Tools

- `aim_create_entities` - Add new people, projects, events
- `aim_create_relations` - Link entities together  
- `aim_add_observations` - Add facts to existing entities
- `aim_read_graph` - View entire memory for a user
- `aim_search_nodes` - Find information by keyword
- `aim_open_nodes` - Retrieve specific entities by name
- `aim_list_contexts` - Show available contexts for a user
- `aim_delete_entities` - Remove entities
- `aim_delete_observations` - Remove specific facts
- `aim_delete_relations` - Remove connections

### Parameters

- `user_id` (required) - The ID of the user whose data to access
- `context` (optional) - Organize data by context (default: 'default')

### Context System

Organize information into separate knowledge graphs:

- `default` - General information (used when context is omitted)
- `work` - Professional/work-related information
- `personal` - Private/personal information  
- `health` - Medical/health information
- Custom contexts - Any descriptive name you choose

## Database Schema

The system uses four main tables:

```sql
-- Users table
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Entities table  
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  UNIQUE(user_id, context, name)
);

-- Observations table
CREATE TABLE observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
);

-- Relations table
CREATE TABLE relations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT 'default',
  from_entity TEXT NOT NULL,
  to_entity TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  UNIQUE(user_id, context, from_entity, to_entity, relation_type)
);
```

## Usage Examples

### Basic Usage

```javascript
// Create entities for a user
aim_create_entities({
  user_id: "id_abc123def456",
  entities: [{
    name: "Alice_Johnson",
    entityType: "person", 
    observations: ["Software engineer", "Likes coffee"]
  }]
})

// Create relationships
aim_create_relations({
  user_id: "id_abc123def456",
  relations: [{
    from: "Alice_Johnson",
    to: "TechCorp",
    relationType: "works_at"
  }]
})

// Search for information
aim_search_nodes({
  user_id: "id_abc123def456",
  query: "engineer"
})
```

### Context-Based Organization

```javascript
// Work context
aim_create_entities({
  user_id: "id_abc123def456",
  context: "work",
  entities: [{
    name: "Q4_Project",
    entityType: "project",
    observations: ["Due December 2024", "High priority"]
  }]
})

// Personal context  
aim_create_entities({
  user_id: "id_abc123def456",
  context: "personal",
  entities: [{
    name: "Mom",
    entityType: "person",
    observations: ["Birthday March 15th", "Loves gardening"]
  }]
})

// List available contexts
aim_list_contexts({
  user_id: "id_abc123def456"
})
```

## Migration from v1.x

If you're upgrading from the file-based version:

1. **Export your data**: Use the old version to export your knowledge graphs
2. **Set up Turso**: Create your cloud database
3. **Create users**: Use the API to create user accounts
4. **Import data**: Use the new MCP tools to recreate your knowledge graphs
5. **Update configuration**: Switch to the new environment-based configuration

## Security Considerations

- **API Secret**: Keep your `USER_API_SECRET` secure and rotate it regularly
- **Database Access**: Turso auth tokens should be kept secure
- **User Isolation**: Each user's data is completely isolated
- **Network Security**: The API runs on localhost by default

## Troubleshooting

### Common Issues

**"User with ID not found" error:**
- Ensure the user exists by calling the `/users` API endpoint
- Verify you're using the correct user ID

**"Invalid API secret" error:**
- Check that `X-API-Secret` header matches your configured secret
- Verify the secret is set in your environment

**Database connection errors:**
- Verify your Turso database URL and auth token
- Check that your database is active in the Turso dashboard

**Port conflicts:**
- Change `USER_API_PORT` if port 3001 is already in use
- Ensure the port is not blocked by firewall

### Debug Mode

Enable debug logging by setting `DEBUG=true` in your environment:

```env
DEBUG=true
```

## Requirements

- Node.js 18+
- Turso database account
- MCP-compatible AI platform

## License

MIT

## Contributing

Contributions welcome! Please read our contributing guidelines and submit pull requests to our GitHub repository.