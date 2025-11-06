# MCP Knowledge Graph Usage Examples

This document shows how to use the MCP Knowledge Graph tools with user IDs.

## Prerequisites

1. Server is running: `node dist/index.js`
2. You have created users via the REST API
3. You have user IDs to work with

## Basic Usage Examples

### 1. Create Entities

```json
{
  "tool": "aim_create_entities",
  "arguments": {
    "user_id": "id_abc123def456",
    "entities": [
      {
        "name": "John_Smith",
        "entityType": "person",
        "observations": [
          "Software engineer at TechCorp",
          "Specializes in backend development",
          "Enjoys hiking on weekends"
        ]
      },
      {
        "name": "TechCorp",
        "entityType": "company",
        "observations": [
          "Technology company",
          "Founded in 2010",
          "Headquarters in San Francisco"
        ]
      }
    ]
  }
}
```

### 2. Create Relations

```json
{
  "tool": "aim_create_relations",
  "arguments": {
    "user_id": "id_abc123def456",
    "relations": [
      {
        "from": "John_Smith",
        "to": "TechCorp",
        "relationType": "works_at"
      }
    ]
  }
}
```

### 3. Search for Information

```json
{
  "tool": "aim_search_nodes",
  "arguments": {
    "user_id": "id_abc123def456",
    "query": "engineer"
  }
}
```

### 4. Read Entire Graph

```json
{
  "tool": "aim_read_graph",
  "arguments": {
    "user_id": "id_abc123def456"
  }
}
```

## Context-Based Organization

### Work Context

```json
{
  "tool": "aim_create_entities",
  "arguments": {
    "user_id": "id_abc123def456",
    "context": "work",
    "entities": [
      {
        "name": "Q4_Project",
        "entityType": "project",
        "observations": [
          "Due December 2024",
          "High priority initiative",
          "Involves machine learning components"
        ]
      }
    ]
  }
}
```

### Personal Context

```json
{
  "tool": "aim_create_entities",
  "arguments": {
    "user_id": "id_abc123def456",
    "context": "personal",
    "entities": [
      {
        "name": "Mom",
        "entityType": "person",
        "observations": [
          "Birthday March 15th",
          "Loves gardening",
          "Lives in Portland"
        ]
      }
    ]
  }
}
```

### List Available Contexts

```json
{
  "tool": "aim_list_contexts",
  "arguments": {
    "user_id": "id_abc123def456"
  }
}
```

## Advanced Usage

### Add Observations to Existing Entity

```json
{
  "tool": "aim_add_observations",
  "arguments": {
    "user_id": "id_abc123def456",
    "observations": [
      {
        "entityName": "John_Smith",
        "contents": [
          "Recently promoted to senior engineer",
          "Leading the new API project"
        ]
      }
    ]
  }
}
```

### Open Specific Entities

```json
{
  "tool": "aim_open_nodes",
  "arguments": {
    "user_id": "id_abc123def456",
    "names": ["John_Smith", "TechCorp"]
  }
}
```

### Delete Operations

```json
{
  "tool": "aim_delete_observations",
  "arguments": {
    "user_id": "id_abc123def456",
    "deletions": [
      {
        "entityName": "John_Smith",
        "observations": ["Enjoys hiking on weekends"]
      }
    ]
  }
}
```

```json
{
  "tool": "aim_delete_relations",
  "arguments": {
    "user_id": "id_abc123def456",
    "relations": [
      {
        "from": "John_Smith",
        "to": "TechCorp",
        "relationType": "works_at"
      }
    ]
  }
}
```

```json
{
  "tool": "aim_delete_entities",
  "arguments": {
    "user_id": "id_abc123def456",
    "names": ["John_Smith"]
  }
}
```

## Multi-User Isolation

Each user has completely separate data:

```json
// User 1's data
{
  "tool": "aim_create_entities",
  "arguments": {
    "user_id": "id_user1_abc123",
    "entities": [{"name": "Alice", "entityType": "person", "observations": ["Friend"]}]
  }
}

// User 2's data (completely separate)
{
  "tool": "aim_create_entities", 
  "arguments": {
    "user_id": "id_user2_def456",
    "entities": [{"name": "Alice", "entityType": "person", "observations": ["Colleague"]}]
  }
}
```

## Error Handling

The system will return errors for:

- Invalid user IDs
- Missing required parameters
- Database connection issues
- Duplicate entity names within the same context

Example error response:
```json
{
  "error": "User with ID id_invalid_user not found"
}
```

## Best Practices

1. **Use descriptive entity names**: Use underscores for multi-word names (e.g., "John_Smith")
2. **Organize with contexts**: Use contexts to separate different types of information
3. **Store user IDs securely**: Keep user IDs in your application's secure storage
4. **Handle errors gracefully**: Always check for error responses from the tools
5. **Use specific observations**: Make observations detailed and specific for better searchability