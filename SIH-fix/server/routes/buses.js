const router = require('express').Router();
const Bus = require('../models/bus.model');
const crypto = require('crypto');

// --- In-Memory Cache for the main GET / route ---
let cache = { etag: null, payload: null, ts: 0 };
const CACHE_TTL = 1000; // 1 second cache

// Helper function to safely escape regex characters
function escapeRegex(str = '') {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}


// --- API ROUTES ---

// GET all buses (with caching)
router.get('/', async (req, res) => {
  try {
    const now = Date.now();
    if (cache.payload && (now - cache.ts) < CACHE_TTL) {
      const ifNone = req.get('If-None-Match');
      if (ifNone && ifNone === cache.etag) return res.status(304).end();
      res.set('ETag', cache.etag);
      return res.json(cache.payload);
    }

    const buses = await Bus.find({}, { routeGeometry: 0, routeProfile: 0 }).lean();
     if (buses.length > 500) {
      const payload = { buses, total: buses.length };
      // do not cache large payloads to avoid memory growth
      const ifNone = req.get('If-None-Match');
      res.json(payload);
      return;
    }
    const payload = { buses, total: buses.length };
    const etag = crypto.createHash('md5').update(JSON.stringify(payload)).digest('hex');
    cache = { etag, payload, ts: now };

    const ifNone = req.get('If-None-Match');
    if (ifNone && ifNone === etag) return res.status(304).end();
    res.set('ETag', etag);
    res.json(payload);
  } catch (err) {
    console.error('Error fetching all buses:', err);
    res.status(500).json({ error: err.message || 'Internal error' });
  }
});


// GET a single bus by its bus number (case-insensitive)
router.get("/search/bus/:busNumber", async (req, res) => {
  try {
    const busNumber = (req.params.busNumber || '').trim();
    if (!busNumber) {
        return res.status(400).json({ error: 'busNumber parameter is required' });
    }

    const bus = await Bus.findOne(
        { busNumber: { $regex: new RegExp(`^${escapeRegex(busNumber)}$`, 'i') } },
        { routeGeometry: 0, routeProfile: 0 } // Exclude heavy fields for performance
    ).lean();

    if (!bus) {
        return res.status(404).json({ message: "Bus not found" });
    }
    // CORRECTED: Wrap the response in a 'bus' object as the frontend expects
    res.json({ bus });

  } catch (err) {
    console.error('Error searching by bus number:', err);
    res.status(500).json({ error: err.message || 'Internal error' });
  }
});

// POST /update-location - CORRECTED
router.post('/update-location', async (req, res) => {
  try {
    const { busNumber, coordinates, timestamp, heading } = req.body;

    // --- Validation ---
    if (!busNumber || !Array.isArray(coordinates) || coordinates.length !== 2) {
      return res.status(400).json({ error: 'busNumber and coordinates [lng,lat] are required' });
    }
    const lng = Number(coordinates[0]);
    const lat = Number(coordinates[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      return res.status(400).json({ error: 'Coordinates must be valid numbers' });
    }
    
    const ts = timestamp || new Date().toISOString();

    // --- Database Update ---
    // FIX: Simplified the query to only use 'busNumber', which is defined in the schema.
    // The incorrect query for the 'number' field was causing the 500 error.
    const updatedBus = await Bus.findOneAndUpdate(
      { busNumber: busNumber }, // Find the bus by its correct field name
      {
        $set: {
          coordinates: [lng, lat],
          lastUpdated: ts,
          heading: heading || 0, // Store heading for better icon rotation
          isActive: true
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true } // upsert creates the bus if it doesn't exist
    );

    if (!updatedBus) {
        // This case is unlikely with upsert:true, but good for safety
        return res.status(404).json({ error: 'Bus could not be found or created' });
    }

    // --- Real-time Emission ---
    const io = req.app.get('io');
    if (io) {
      io.emit('bus-location-update', {
        busNumber,
        coordinates: [lng, lat],
        heading: updatedBus.heading,
        ts,
      });
    }

    return res.json({ success: true, message: 'Location updated' });

  } catch (err) {
    console.error('Error in /update-location:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// GET all buses that match a specific route, including intermediate stops
router.get("/search/route", async (req, res) => {
  const source = (req.query.source || '').trim();
  const destination = (req.query.destination || '').trim();

  if (!source || !destination) {
    return res.status(400).json({ error: 'Source and destination query parameters are required' });
  }

  try {
    const sReg = new RegExp(escapeRegex(source), 'i');
    const dReg = new RegExp(escapeRegex(destination), 'i');

    const buses = await Bus.aggregate([
      {
        $match: {
          $and: [
            { $or: [{ 'source.name': sReg }, { 'stops.name': sReg }, { 'destination.name': sReg }] },
            { $or: [{ 'source.name': dReg }, { 'stops.name': dReg }, { 'destination.name': dReg }] }
          ]
        }
      },
      {
        $addFields: {
          fullRouteNames: { $concatArrays: [ ["$source.name"], "$stops.name", ["$destination.name"] ] }
        }
      },
      {
        $addFields: {
          sourceIndex: { $indexOfArray: [ "$fullRouteNames", { $arrayElemAt: [ { $filter: { input: "$fullRouteNames", as: "item", cond: { $regexMatch: { input: "$$item", regex: sReg } } } }, 0 ] } ] },
          destinationIndex: { $indexOfArray: [ "$fullRouteNames", { $arrayElemAt: [ { $filter: { input: "$fullRouteNames", as: "item", cond: { $regexMatch: { input: "$$item", regex: dReg } } } }, 0 ] } ] }
        }
      },
      {
        $match: {
          sourceIndex: { $gte: 0 },
          destinationIndex: { $gte: 0 },
          $expr: { $lt: ["$sourceIndex", "$destinationIndex"] }
        }
      },
      {
        $project: {
          fullRouteNames: 0, sourceIndex: 0, destinationIndex: 0,
          routeGeometry: 0, routeProfile: 0
        }
      }
    ]);

    return res.json({ buses, total: buses.length });

  } catch (err) {
    console.error('Error searching route:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});

router.post('/update-status', async (req, res) => {
  try {
    const { busNumber, isActive, status } = req.body;
    if (!busNumber || typeof isActive !== 'boolean' || !status) {
      return res.status(400).json({ error: 'busNumber, isActive (boolean), and status are required' });
    }

    const update = {
      $set: {
        isActive,
        status,
        isLiveTracked: isActive, // Link live tracking to the active state from the driver portal
        lastUpdated: new Date(),
      }
    };

    const bus = await Bus.findOneAndUpdate(
      { busNumber: { $regex: new RegExp(`^${escapeRegex(busNumber)}$`, 'i') } },
      update,
      { new: true, upsert: false }
    ).lean();

    if (!bus) {
      return res.status(404).json({ error: 'Bus not found' });
    }

    // Emit a socket event so the map UI updates instantly
    const io = req.app.get('io');
    if (io) {
      io.emit('bus-status-update', {
        busNumber: bus.busNumber,
        isActive: bus.isActive,
        status: bus.status
      });
    }

    return res.json({ success: true, bus });
  } catch (err) {
    console.error('Error in /update-status:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});

router.post('/', async (req, res) => {
  try {
    // Note: The frontend sends 'number' but the model expects 'busNumber'
    const busData = {
      ...req.body,
      busNumber: req.body.number || req.body.busNumber,
    };
    delete busData.number; // Clean up the redundant field

    const newBus = new Bus(busData);
    const savedBus = await newBus.save();
    
    // Invalidate cache so the new bus appears on the next fetch
    cache = { etag: null, payload: null, ts: 0 };

    res.status(201).json(savedBus);
  } catch (err) {
    console.error('Error creating bus:', err);
    // Handle potential duplicate key error for busNumber
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A bus with this number already exists.' });
    }
    res.status(400).json({ error: err.message || 'Failed to create bus' });
  }
});

// PUT to update a bus by its ID (Update)
router.put('/:id', async (req, res) => {
  try {
    const busId = req.params.id;
    const updateData = { ...req.body };
    
    // Again, handle the 'number' vs 'busNumber' difference
    if (updateData.number) {
      updateData.busNumber = updateData.number;
      delete updateData.number;
    }

    const updatedBus = await Bus.findByIdAndUpdate(busId, updateData, { new: true, runValidators: true }).lean();

    if (!updatedBus) {
      return res.status(404).json({ error: 'Bus not found' });
    }
    
    // Invalidate cache
    cache = { etag: null, payload: null, ts: 0 };

    res.json(updatedBus);
  } catch (err) {
    console.error('Error updating bus:', err);
    res.status(400).json({ error: err.message || 'Failed to update bus' });
  }
});

// DELETE a bus by its ID (Delete)
router.delete('/:id', async (req, res) => {
  try {
    const busId = req.params.id;
    const deletedBus = await Bus.findByIdAndDelete(busId);

    if (!deletedBus) {
      return res.status(404).json({ error: 'Bus not found' });
    }
    
    // Invalidate cache
    cache = { etag: null, payload: null, ts: 0 };

    res.status(200).json({ message: 'Bus deleted successfully' });
  } catch (err) {
    console.error('Error deleting bus:', err);
    res.status(500).json({ error: err.message || 'Internal error' });
  }
});


module.exports = router;