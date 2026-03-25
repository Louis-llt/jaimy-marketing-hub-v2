import express from 'express';
import { randomUUID } from 'crypto';
import { listMCPTools, callMCPTool, hasTool } from '@claude-flow/cli/dist/src/mcp-client.js';

const app = express();
const PORT = process.env.PORT || 3000;
const AUTH_TOKEN = process.env.RUFLO_AUTH_TOKEN || '';
const sessionId = `mcp-${Date.now()}-${randomUUID().slice(0, 8)}`;

app.use(express.json({ limit: '10mb' }));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

if (AUTH_TOKEN) {
  app.use('/rpc', (req, res, next) => {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (token !== AUTH_TOKEN) return res.status(401).json({ error: 'Unauthorized' });
    next();
  });
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', sessionId, uptime: process.uptime() });
});

app.get('/info', (req, res) => {
  const tools = listMCPTools();
  res.json({ name: 'jaimy-ruflo-service', version: '1.0.0', toolCount: tools.length, sessionId });
});

app.get('/tools', (req, res) => {
  const tools = listMCPTools();
  res.json({ tools: tools.map(t => ({ name: t.name, description: t.description })) });
});

app.post('/rpc', async (req, res) => {
  const { jsonrpc, id, method, params } = req.body;
  if (jsonrpc !== '2.0') return res.json({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid JSON-RPC version' } });

  try {
    switch (method) {
      case 'initialize':
        return res.json({ jsonrpc: '2.0', id, result: { protocolVersion: '2024-11-05', serverInfo: { name: 'jaimy-ruflo-service', version: '1.0.0' }, capabilities: { tools: { listChanged: true } } } });
      case 'tools/list': {
        const tools = listMCPTools();
        return res.json({ jsonrpc: '2.0', id, result: { tools: tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) } });
      }
      case 'tools/call': {
        const toolName = params?.name;
        if (!hasTool(toolName)) return res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Tool not found: ${toolName}` } });
        const result = await callMCPTool(toolName, params?.arguments || {}, { sessionId });
        return res.json({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] } });
      }
      case 'ping':
        return res.json({ jsonrpc: '2.0', id, result: {} });
      default:
        return res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (error) {
    return res.json({ jsonrpc: '2.0', id, error: { code: -32603, message: error instanceof Error ? error.message : 'Internal error' } });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Ruflo MCP HTTP server running on port ${PORT}`);
  const tools = listMCPTools();
  console.log(`Tools loaded: ${tools.length}`);
});
