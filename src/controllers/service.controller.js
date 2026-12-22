import { getCollection } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildIdFilter, readRouteId } from "../utils/objectId.js";
import {
  buildEmailFieldClauses,
  buildIdFieldClauses,
  buildOwnershipFilter,
  buildSearchRegex,
} from "../utils/query.js";
import {
  isPlainObject,
  normalizeEmail,
  readNumber,
  readString,
  toDate,
} from "../utils/validation.js";

const SERVICES_COLLECTION = "services";
const SERVICE_MODES = ["Home Visit", "Shop Drop-off"];
const SERVICE_MODE_VARIANTS = {
  "Home Visit": ["Home Visit", "home-visit"],
  "Shop Drop-off": ["Shop Drop-off", "shop-drop-off"],
};
const APPROVAL_STATUSES = ["pending", "approved", "rejected"];
const TECHNICIAN_EMAIL_FIELDS = ["technicianEmail", "TechnicianEmail", "email"];

function getServicesCollection() {
  return getCollection(SERVICES_COLLECTION);
}

/**
 * Accept both display labels ("Shop Drop-off") and kebab-case values
 * ("shop-drop-off"), returning the canonical display label stored in MongoDB.
 */
function normalizeServiceMode(value) {
  const raw = readString(value).toLowerCase().replace(/[\s_]+/g, "-");

  if (raw === "home-visit") {
    return "Home Visit";
  }

  if (raw === "shop-drop-off") {
    return "Shop Drop-off";
  }

  return null;
}

/**
 * Older service documents may use `TechnicianEmail` or `email`; newer writes
 * use the canonical `technicianEmail` field. Match all three.
 */
function technicianEmailConditions(email) {
  return buildEmailFieldClauses(TECHNICIAN_EMAIL_FIELDS, email);
}

function technicianOwnershipFilter({ ownerId, ownerEmail }) {
  return buildOwnershipFilter({
    idField: "technicianId",
    id: ownerId,
    emailFields: TECHNICIAN_EMAIL_FIELDS,
    email: ownerEmail,
  });
}

function resolveSortOption(sort) {
  if (sort === "oldest") {
    return { createdAt: 1, _id: 1 };
  }

  if (sort === "price-low") {
    return { basePrice: 1, _id: 1 };
  }

  if (sort === "price-high") {
    return { basePrice: -1, _id: -1 };
  }

  return { createdAt: -1, _id: -1 };
}

function buildServiceFilter(query) {
  const conditions = [];

  const category = readString(query.category);

  if (category) {
    conditions.push({ category });
  }

  const serviceMode = readString(query.serviceMode);

  if (serviceMode) {
    const canonicalMode = normalizeServiceMode(serviceMode);

    conditions.push({
      serviceMode: canonicalMode
        ? { $in: SERVICE_MODE_VARIANTS[canonicalMode] }
        : serviceMode,
    });
  }

  const technicianEmail = normalizeEmail(query.technicianEmail);

  if (technicianEmail) {
    conditions.push({
      $or: technicianEmailConditions(technicianEmail),
    });
  }

  const technicianId = readString(query.technicianId);

  if (technicianId) {
    const clauses = buildIdFieldClauses("technicianId", technicianId);

    if (clauses.length > 0) {
      conditions.push(clauses[0]);
    }
  }

  const approvalStatus = readString(query.approvalStatus).toLowerCase();

  if (APPROVAL_STATUSES.includes(approvalStatus)) {
    conditions.push({ approvalStatus });
  }

  const isAvailable = readString(query.isAvailable).toLowerCase();

  if (isAvailable === "true" || isAvailable === "false") {
    conditions.push({ isAvailable: isAvailable === "true" });
  }

  const search = readString(query.search);

  if (search) {
    const regex = buildSearchRegex(search);

    conditions.push({
      $or: [
        { title: regex },
        { category: regex },
        { description: regex },
        { serviceArea: regex },
        { technicianName: regex },
      ],
    });
  }

  return conditions.length > 0 ? { $and: conditions } : {};
}

export const getServices = asyncHandler(async (req, res) => {
  const collection = await getServicesCollection();

  const services = await collection
    .find(buildServiceFilter(req.query))
    .sort(resolveSortOption(readString(req.query.sort)))
    .toArray();

  res.json(services);
});

export const getServicesByTechnician = asyncHandler(async (req, res) => {
  const requestedEmail = normalizeEmail(req.params.email);
  const email =
    req.user?.role === "admin"
      ? requestedEmail
      : normalizeEmail(req.user?.email);

  if (!email) {
    throw new ApiError(400, "Technician email is required.");
  }

  const collection = await getServicesCollection();

  const services = await collection
    .find({ $or: technicianEmailConditions(email) })
    .sort({ createdAt: -1, _id: -1 })
    .toArray();

  res.json(services);
});

export const getPublicService = asyncHandler(async (req, res) => {
  const id = readRouteId(req.params.id, "service id");
  const collection = await getServicesCollection();

  const service = await collection.findOne({
    $and: [
      buildIdFilter(id),
      { approvalStatus: "approved", isAvailable: { $ne: false } },
    ],
  });

  if (!service) {
    throw new ApiError(404, "Service not found.");
  }

  res.json({
    success: true,
    message: "Service fetched successfully.",
    data: service,
  });
});

export const createService = asyncHandler(async (req, res) => {
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid service details.");
  }

  const title = readString(body.title);

  if (!title) {
    throw new ApiError(400, "Service title is required.");
  }

  const category = readString(body.category);

  if (!category) {
    throw new ApiError(400, "Service category is required.");
  }

  const description = readString(body.description);

  if (!description) {
    throw new ApiError(400, "Service description is required.");
  }

  const basePrice = readNumber(body.basePrice, 0);

  if (basePrice < 0) {
    throw new ApiError(400, "basePrice cannot be negative.");
  }

  const technicianEmail = normalizeEmail(req.user?.email);

  if (!technicianEmail) {
    throw new ApiError(400, "Your account is missing an email address.");
  }

  const technicianName = readString(req.user?.name) || "Technician";

  const serviceMode = normalizeServiceMode(body.serviceMode) || "Home Visit";
  const now = new Date();

  const service = {
    title,
    category,
    description,
    image: readString(body.image),
    basePrice,
    estimatedDuration: readString(body.estimatedDuration || body.duration),
    serviceMode,
    serviceArea: readString(body.serviceArea),
    technicianId: readString(req.user?.id),
    technicianName,
    technicianEmail,
    approvalStatus: "pending",
    isAvailable: body.isAvailable !== false && body.isAvailable !== "false",
    rating: 0,
    reviewCount: 0,
    createdAt: toDate(body.createdAt, now),
    updatedAt: now,
  };

  const collection = await getServicesCollection();
  const result = await collection.insertOne(service);

  res.status(201).json({
    success: true,
    message: "Service added successfully.",
    id: result.insertedId.toString(),
    result,
  });
});

export const updateService = asyncHandler(async (req, res) => {
  const rawId = readRouteId(req.params.id, "service id");
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid service details.");
  }

  const isAdmin = req.user?.role === "admin";
  const ownerFilter = isAdmin
    ? null
    : technicianOwnershipFilter({
        ownerId: readString(req.user?.id),
        ownerEmail: normalizeEmail(req.user?.email),
      });

  if (!isAdmin && !ownerFilter) {
    throw new ApiError(400, "Technician account details are required.");
  }

  const updates = { ...body };

  delete updates._id;
  delete updates.id;

  if ("title" in updates) {
    updates.title = readString(updates.title);

    if (!updates.title) {
      throw new ApiError(400, "Service title is required.");
    }
  }

  if ("category" in updates) {
    updates.category = readString(updates.category);

    if (!updates.category) {
      throw new ApiError(400, "Service category is required.");
    }
  }

  if ("description" in updates) {
    updates.description = readString(updates.description);

    if (!updates.description) {
      throw new ApiError(400, "Service description is required.");
    }
  }

  if ("basePrice" in updates) {
    const basePrice = readNumber(updates.basePrice, Number.NaN);

    if (!Number.isFinite(basePrice) || basePrice < 0) {
      throw new ApiError(400, "basePrice must be a positive number.");
    }

    updates.basePrice = basePrice;
  }

  if ("duration" in updates) {
    if (!("estimatedDuration" in updates)) {
      updates.estimatedDuration = readString(updates.duration);
    }

    delete updates.duration;
  }

  if ("serviceMode" in updates) {
    const serviceMode = normalizeServiceMode(updates.serviceMode);

    if (!serviceMode) {
      throw new ApiError(400, "Invalid service mode.");
    }

    updates.serviceMode = serviceMode;
  }

  if ("isAvailable" in updates) {
    updates.isAvailable =
      updates.isAvailable !== false && updates.isAvailable !== "false";
  }

  if ("approvalStatus" in updates) {
    const approvalStatus = readString(updates.approvalStatus).toLowerCase();

    if (!APPROVAL_STATUSES.includes(approvalStatus)) {
      throw new ApiError(400, "Invalid approval status.");
    }

    updates.approvalStatus = approvalStatus;

    if (!("reviewedAt" in updates)) {
      updates.reviewedAt = new Date();
    }
  }

  if ("reviewedAt" in updates) {
    updates.reviewedAt = toDate(updates.reviewedAt, new Date());
  }

  if ("reviewedBy" in updates) {
    updates.reviewedBy = readString(updates.reviewedBy);
  }

  if ("technicianEmail" in updates) {
    updates.technicianEmail = normalizeEmail(updates.technicianEmail);
  }

  if ("TechnicianEmail" in updates) {
    updates.TechnicianEmail = normalizeEmail(updates.TechnicianEmail);
  }

  if ("image" in updates) {
    updates.image = readString(updates.image);
  }

  if ("estimatedDuration" in updates) {
    updates.estimatedDuration = readString(updates.estimatedDuration);
  }

  if ("serviceArea" in updates) {
    updates.serviceArea = readString(updates.serviceArea);
  }

  if ("technicianName" in updates) {
    updates.technicianName = readString(updates.technicianName);
  }

  if ("technicianId" in updates) {
    updates.technicianId = readString(updates.technicianId);
  }

  if ("createdAt" in updates) {
    updates.createdAt = toDate(updates.createdAt, new Date());
  }

  if (!isAdmin) {
    delete updates.technicianId;
    delete updates.technicianEmail;
    delete updates.TechnicianEmail;
    delete updates.technicianName;
    delete updates.createdAt;
    delete updates.reviewedAt;
    delete updates.reviewedBy;

    // Technician edits always go back into the admin review queue.
    if ("approvalStatus" in updates) {
      updates.approvalStatus = "pending";
    }
  }

  updates.updatedAt = new Date();

  const filter = ownerFilter
    ? { $and: [buildIdFilter(rawId), ownerFilter] }
    : buildIdFilter(rawId);

  const collection = await getServicesCollection();
  const result = await collection.updateOne(filter, { $set: updates });

  if (result.matchedCount === 0) {
    throw new ApiError(
      404,
      ownerFilter
        ? "That service could not be found on your account."
        : "Service not found."
    );
  }

  res.json({
    success: true,
    message: "Service updated successfully.",
    result,
  });
});

export const deleteService = asyncHandler(async (req, res) => {
  const rawId = readRouteId(req.params.id, "service id");
  const isAdmin = req.user?.role === "admin";
  const ownerFilter = isAdmin
    ? null
    : technicianOwnershipFilter({
        ownerId: readString(req.user?.id),
        ownerEmail: normalizeEmail(req.user?.email),
      });

  if (!isAdmin && !ownerFilter) {
    throw new ApiError(400, "Technician account details are required.");
  }

  const filter = ownerFilter
    ? { $and: [buildIdFilter(rawId), ownerFilter] }
    : buildIdFilter(rawId);

  const collection = await getServicesCollection();
  const result = await collection.deleteOne(filter);

  if (result.deletedCount === 0) {
    throw new ApiError(
      404,
      ownerFilter
        ? "That service could not be found on your account."
        : "Service not found."
    );
  }

  res.json({
    success: true,
    message: "Service deleted successfully.",
    result,
  });
});

export const approvedService = asyncHandler(async (req, res) => {
  const { q, category, mode, sort } = req.query;
  const requestedLimit = Math.floor(readNumber(req.query.limit, 0));
  const limit = requestedLimit > 0 ? Math.min(requestedLimit, 50) : 0;

  const find = {
    approvalStatus: "approved",
    isAvailable: { $ne: false },
  };

  const categoryValue = readString(category);

  if (categoryValue) {
    find.category = categoryValue;
  }

  const modeValue = readString(mode);

  if (modeValue) {
    const canonicalMode = normalizeServiceMode(modeValue);

    find.serviceMode = canonicalMode
      ? { $in: SERVICE_MODE_VARIANTS[canonicalMode] }
      : modeValue;
  }

  const search = readString(q);

  if (search) {
    const regex = buildSearchRegex(search);

    find.$or = [
      { title: regex },
      { category: regex },
      { description: regex },
      { serviceArea: regex },
      { technicianName: regex },
    ];
  }

  let sortOption = { createdAt: -1, _id: -1 };

  if (sort === "oldest") {
    sortOption = { createdAt: 1, _id: 1 };
  } else if (sort === "price-low") {
    sortOption = { basePrice: 1, _id: 1 };
  } else if (sort === "price-high") {
    sortOption = { basePrice: -1, _id: -1 };
  }

  const collection = await getServicesCollection();
  let cursor = collection.find(find).sort(sortOption);

  if (limit > 0) {
    cursor = cursor.limit(limit);
  }

  const services = await cursor.toArray();

  res.json({
    success: true,
    message: "Services fetched successfully",
    data: services,
  });
});
