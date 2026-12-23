-- Dumps PoB's OWN node positions and connector arcs (its PassiveTree class, run headless) as ground truth for extract.mjs.
-- Usage (cwd = a PoB checkout's src folder): luahost.exe ..\runtime <this file> <folder with boot.lua> <out.json>
local HERE, OUT = ...
dofile(HERE .. "/boot.lua")
local json = require "dkjson"
newBuild()
local tree = build.spec.tree
local out = { nodes = {}, connectors = #tree.connectors, edges = {} }
for id, n in pairs(tree.nodes) do
	out.nodes[#out.nodes + 1] = { id = id, x = n.x, y = n.y, type = n.type, asc = n.ascendancyName, angle = n.angle }
end
-- Re-run PoB's BuildConnector for every connector it kept, recording what it hands to BuildArc.
local rec
tree.BuildArc = function(self, arcAngle, orbit, cx, cy, angle, connector, mirrored)
	connector.type = "Orbit" .. orbit
	rec = rec or { orbit = orbit, cx = cx, cy = cy, angle = angle, sweep = 0, calls = 0 }
	rec.sweep, rec.calls = rec.sweep + arcAngle, rec.calls + 1
end
local want = {}
for _, c in ipairs(tree.connectors) do want[c.nodeId1 .. ":" .. c.nodeId2] = true want[c.nodeId2 .. ":" .. c.nodeId1] = true end
for _, node in pairs(tree.nodes) do
	for _, conn in pairs(node.connections or {}) do
		local other = tree.nodes[conn.id]
		if other and want[node.id .. ":" .. conn.id] then
			rec = nil
			local r = tree:BuildConnector(node, other, conn)
			if r then out.edges[#out.edges + 1] = { a = node.id, b = conn.id, o = conn.orbit, arc = rec } end
		end
	end
end
local f = io.open(OUT, "w") f:write(json.encode(out)) f:close()
io.write(#out.nodes, " nodes ", #out.edges, " edges ", out.connectors, " connectors\n")
