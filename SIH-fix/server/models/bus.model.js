const mongoose = require('mongoose');
const Schema = mongoose.Schema;

// A sub-schema for any location point (source, destination, or stop)
const LocationSchema = new Schema({
  name: { type: String, required: true },
  // STANDARDIZED: Using [longitude, latitude] for GeoJSON compatibility
  coords: { type: [Number], required: true } // [longitude, latitude]
}, { _id: false });

const busSchema = new Schema({
  busNumber: { type: String, required: true, unique: true, index: true }, // Index for fast lookups
  source: { type: LocationSchema },
  destination: { type: LocationSchema, required: false },
  
  assignedDriver: { 
    type: Schema.Types.ObjectId, 
    ref: 'Driver', 
    default: null 
  },
  stops: [LocationSchema],

  // --- Live Tracking ---
  // STANDARDIZED: Using [longitude, latitude]
  coordinates: { type: [Number], default: [0, 0], index: '2dsphere' }, // 2dsphere index for geo-queries
  
  heading: { type: Number, default: 0 },
  speed: { type: Number, default: 0 },
  status: { type: String, default: 'On Time', enum: ['On Time', 'Delayed', 'Early', 'On Break', 'Emergency', 'Inactive'] },
  
  // ENHANCED: Storing passengers as numbers for easier querying
  passengerCount: { type: Number, default: 0 },
  capacity: { type: Number, default: 40 },

  nextStop: { type: String, default: 'N/A' },
  eta: { type: String, default: 'N/A' },
  isActive: { type: Boolean, default: false },
  isAtStop: { type: Boolean, default: false },
  currentStopIndex: { type: Number, default: -1 },

  // --- Route & Location History ---
  routeGeometry: {
    type: {
      type: String,
      enum: ['LineString'],
      default: 'LineString'
    },
    coordinates: {
      type: [[Number]], // Array of [longitude, latitude]
      default: []
    }
  },
  
  // SUGGESTION: Trim this array in your application logic before saving.
  // For example, always keep the last 50 locations.
  recentLocations: [{
    coordinates: [Number], // [longitude, latitude]
    ts: Date
  }]
}, { timestamps: true }); // Adds createdAt and updatedAt automatically

const Bus = mongoose.model('Bus', busSchema);

module.exports = Bus;