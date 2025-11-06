#!/bin/bash

# Example script showing how to use the User Management API
# Make sure the server is running first: node dist/index.js

API_URL="http://localhost:3001"
API_SECRET="your-secret-key-for-user-creation"

echo "🚀 MCP Knowledge Graph - User Management Examples"
echo "=================================================="

echo ""
echo "1. Health Check"
echo "---------------"
curl -s "$API_URL/health" | jq '.'

echo ""
echo "2. Create a new user"
echo "-------------------"
USER_RESPONSE=$(curl -s -X POST "$API_URL/users" \
  -H "Content-Type: application/json" \
  -H "X-API-Secret: $API_SECRET" \
  -d '{"username": "john_doe"}')

echo "$USER_RESPONSE" | jq '.'

# Extract user ID for further examples
USER_ID=$(echo "$USER_RESPONSE" | jq -r '.user.id // empty')

if [ -n "$USER_ID" ]; then
  echo ""
  echo "3. Get specific user"
  echo "-------------------"
  curl -s "$API_URL/users/$USER_ID" \
    -H "X-API-Secret: $API_SECRET" | jq '.'
fi

echo ""
echo "4. List all users"
echo "----------------"
curl -s "$API_URL/users" \
  -H "X-API-Secret: $API_SECRET" | jq '.'

echo ""
echo "5. Create another user"
echo "---------------------"
curl -s -X POST "$API_URL/users" \
  -H "Content-Type: application/json" \
  -H "X-API-Secret: $API_SECRET" \
  -d '{"username": "alice_smith"}' | jq '.'

echo ""
echo "✅ User management examples completed!"
echo ""
echo "💡 Tips:"
echo "- Use the user IDs returned above in your MCP tools"
echo "- Each user has completely isolated data"
echo "- Store user IDs securely for your application"