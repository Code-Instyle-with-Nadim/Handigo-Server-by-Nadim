import { getCollection } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildIdFilter, readRouteId } from "../utils/objectId.js";
import { buildEmailFieldClauses, buildIdFieldClauses } from "../utils/query.js";
import {
  isPlainObject,
  normalizeEmail,
  readString,
} from "../utils/validation.js";

const USERS_COLLECTION = "user";
const ASSIGNABLE_ROLES = ["customer", "technician", "admin"];
const USER_PROJECTION = {
  _id: 1,
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  phone: 1,
  area: 1,
  bio: 1,
  createdAt: 1,
  updatedAt: 1,
};

function getUsersCollection() {
  return getCollection(USERS_COLLECTION);
}

export const getUsers = asyncHandler(async (req, res) => {
  const conditions = [];
  const role = readString(req.query.role).toLowerCase();

  if (ASSIGNABLE_ROLES.includes(role)) {
    conditions.push({ role });
  }

  const search = readString(req.query.search);

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = { $regex: escaped, $options: "i" };

    conditions.push({
      $or: [{ name: regex }, { email: regex }],
    });
  }

  const filter =
    conditions.length === 0
      ? {}
      : conditions.length === 1
        ? conditions[0]
        : { $and: conditions };

  const collection = await getUsersCollection();
  const users = await collection
    .find(filter, { projection: USER_PROJECTION })
    .sort({ createdAt: -1, _id: -1 })
    .toArray();

  res.json(users);
});

export const getUserLookup = asyncHandler(async (req, res) => {
  const id = readString(req.query.id);
  const email = normalizeEmail(req.query.email);
  const clauses = [
    ...buildIdFieldClauses("_id", id),
    ...buildEmailFieldClauses(["email"], email),
  ];

  if (clauses.length === 0) {
    res.json({ success: true, data: null });
    return;
  }

  const filter = clauses.length === 1 ? clauses[0] : { $or: clauses };
  const collection = await getUsersCollection();
  const user = await collection.findOne(filter, {
    projection: USER_PROJECTION,
  });

  res.json({
    success: true,
    data: user || null,
  });
});

export const updateUserRole = asyncHandler(async (req, res) => {
  const targetId = readRouteId(req.params.id, "user id");
  const body = req.body;

  if (!isPlainObject(body)) {
    throw new ApiError(400, "Invalid user update.");
  }

  const role = readString(body.role).toLowerCase();

  if (!ASSIGNABLE_ROLES.includes(role)) {
    throw new ApiError(400, "Please choose a valid role.");
  }

  const actorId = readString(req.user?.id);

  if (actorId && actorId.toLowerCase() === targetId.toLowerCase()) {
    throw new ApiError(400, "You cannot change your own role.");
  }

  const collection = await getUsersCollection();
  const result = await collection.updateOne(buildIdFilter(targetId), {
    $set: {
      role,
      updatedAt: new Date(),
    },
  });

  if (result.matchedCount === 0) {
    throw new ApiError(404, "That user could not be found.");
  }

  res.json({
    success: true,
    message: `Role updated to ${role}.`,
    result,
  });
});
