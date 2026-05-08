# Data Endpoints Implementation

This document outlines the four data endpoints implemented in the Node.js backend, mirroring the Python FastAPI backend patterns.

## Endpoints Summary

### 1. GET /api/ads
**Description:** Returns all active ads sorted by display order.

**Python Implementation:**
```python
@app.get("/api/ads")
async def get_ads():
    cursor = ads_col.find({"active": True}).sort("order", 1)
    ads = [_ad_fix(d) async for d in cursor]
    return ads
```

**Node.js Implementation:**
- Finds all ads where `active: true`
- Sorts by `order` field ascending
- Returns array of ads with string `_id` conversion
- Response: `Array<Ad>`

**Example Response:**
```json
[
  {
    "_id": "507f1f77bcf86cd799439011",
    "card_type": "sponsor",
    "title": "Company Name",
    "description": "Description here",
    "media_url": "https://...",
    "order": 1,
    "active": true
  }
]
```

---

### 2. GET /api/courses
**Description:** Returns all courses in the database.

**Python Implementation:**
```python
@app.get("/api/courses")
async def get_courses():
    courses = []
    async for course in courses_col.find():
        courses.append(fix_id(course))
    return courses
```

**Node.js Implementation:**
- Finds all courses with no filters
- Converts MongoDB `_id` to string
- Response: `Array<Course>`

**Expected Course Document Structure:**
```json
{
  "_id": "507f1f77bcf86cd799439012",
  "title": "Web Development Basics",
  "description": "Learn web development from scratch",
  "role_tag": "Frontend",
  "difficulty": "Beginner",
  "image": "https://...",
  "skills": ["HTML", "CSS", "JavaScript"],
  "duration": "6 weeks",
  "price": 0.0,
  "rating": 4.5,
  "total_reviews": 120,
  "instructor": "John Doe",
  "is_premium": false
}
```

---

### 3. GET /api/opportunities
**Description:** Returns all active opportunities with optional filtering.

**Python Implementation:**
```python
@app.get("/api/opportunities")
async def list_opportunities(
    type: Optional[str] = Query(None),
    institution_id: Optional[str] = Query(None)
):
    filters = {}
    if type: filters["type"] = type
    if institution_id: filters["institution_id"] = institution_id
    return await get_all_opportunities(filters)
```

**Node.js Implementation:**
- Finds opportunities where `status: "active"`
- Supports optional query parameters:
  - `type`: Filter by opportunity type (Hackathon, Job, Internship, Competition)
  - `institution_id`: Filter by institution
- Sorts by `createdAt` descending (newest first)
- Response: `Array<Opportunity>`

**Query Examples:**
```
GET /api/opportunities
GET /api/opportunities?type=Hackathon
GET /api/opportunities?institution_id=<institution_id>
GET /api/opportunities?type=Job&institution_id=<institution_id>
```

**Expected Opportunity Document Structure:**
```json
{
  "_id": "507f1f77bcf86cd799439013",
  "title": "Summer Hackathon 2024",
  "organization": "TechCorp",
  "type": "Hackathon",
  "description": "Build innovative solutions",
  "location": "Remote, Online",
  "deadline": "2024-06-30T23:59:59Z",
  "applicantsCount": 45,
  "createdAt": "2024-05-01T10:00:00Z",
  "createdBy": "507f1f77bcf86cd799439010",
  "institution_id": "507f1f77bcf86cd799439010",
  "status": "active",
  "event_link_id": "507f1f77bcf86cd799439014",
  "stages": [
    {
      "name": "Registration",
      "deadline": "2024-06-15T23:59:59Z"
    }
  ]
}
```

---

### 4. GET /api/opportunities/me/overview?limit=8
**Description:** Returns personalized opportunity overview for authenticated users (deadlines + application timeline).

**Authentication:** Required (Bearer token)

**Python Implementation:**
```python
@app.get("/api/opportunities/me/overview")
async def my_overview(user: dict = Depends(get_auth_user), limit: int = 8):
    return await get_learner_opportunity_overview(user["user_id"], limit=limit)
```

**Node.js Implementation:**
- Requires authentication via `authRequired` middleware
- Retrieves user's opportunity applications
- For each application, calculates:
  - Next deadline (prioritizing stage deadlines over registration deadline)
  - Days remaining
  - Application status
- Returns two sections:
  - `upcoming`: Sorted by nearest deadline (limited by `limit` parameter)
  - `timeline`: User's application history (limited by `limit` parameter)

**Query Parameters:**
- `limit`: Maximum number of items per section (default: 8, max: 50)

**Example Response:**
```json
{
  "upcoming": [
    {
      "opportunity_id": "507f1f77bcf86cd799439013",
      "title": "Summer Hackathon 2024",
      "organization": "TechCorp",
      "type": "Hackathon",
      "status": "pending",
      "next_deadline": "2024-06-15T23:59:59Z",
      "next_label": "Registration deadline",
      "days_left": 21
    }
  ],
  "timeline": [
    {
      "_id": "507f1f77bcf86cd799439015",
      "opportunity_id": "507f1f77bcf86cd799439013",
      "user_id": "507f1f77bcf86cd799439016",
      "status": "pending",
      "applied_at": "2024-05-20T10:30:00Z"
    }
  ]
}
```

---

## MongoDB Collections

### ads
- **Indices:**
  - `{ order: 1 }`
- **Fields:**
  - `_id`: ObjectId
  - `active`: Boolean
  - `order`: Number (display order)
  - `card_type`: String
  - `title`: String
  - `description`: String (optional)
  - `media_url`: String (optional)
  - `media_type`: String (optional)

### courses
- **Indices:**
  - `{ role_tag: 1 }`
- **Fields:**
  - `_id`: ObjectId
  - `title`: String
  - `description`: String
  - `role_tag`: String (Backend, Frontend, AI)
  - `difficulty`: String (Beginner, Intermediate, Advanced)
  - Additional optional fields: image, skills, duration, price, rating, instructor, etc.

### opportunities
- **Indices:**
  - `{ createdAt: -1 }`
  - `{ status: 1 }`
- **Fields:**
  - `_id`: ObjectId
  - `title`: String
  - `organization`: String
  - `type`: String (Hackathon, Job, Internship, Competition)
  - `description`: String
  - `location`: String (optional)
  - `deadline`: Date
  - `status`: String (active, closed)
  - `createdAt`: Date
  - `createdBy`: String (institution_id)
  - `institution_id`: String
  - `stages`: Array (optional, for event stages with deadlines)
  - `applicantsCount`: Number (optional)

### opportunity_applications
- **Indices:**
  - `{ user_id: 1 }`
  - `{ opportunity_id: 1 }`
- **Fields:**
  - `_id`: ObjectId
  - `opportunity_id`: String or ObjectId
  - `user_id`: String
  - `status`: String (pending, accepted, rejected)
  - `applied_at`: Date
  - Additional fields: name, email, resume_url, interest_reason

---

## Integration with Frontend

The frontend expects these exact endpoints and response formats:

1. **Ads Component** calls `GET /api/ads` to display banner/sponsor cards
2. **Courses Listing** calls `GET /api/courses` to show available courses
3. **Opportunities Portal** calls `GET /api/opportunities` for browsing opportunities
4. **Learner Dashboard** calls `GET /api/opportunities/me/overview?limit=8` for personalized widgets

---

## Testing

To test these endpoints locally:

```bash
# 1. Start the Node backend
npm start

# 2. Test endpoints
curl http://localhost:3001/api/ads
curl http://localhost:3001/api/courses
curl http://localhost:3001/api/opportunities
curl -H "Authorization: Bearer <token>" http://localhost:3001/api/opportunities/me/overview?limit=8
```

---

## Notes

- All dates are stored as ISO 8601 strings in responses
- MongoDB ObjectIds are converted to strings (JSON serialization)
- The `/api/opportunities/me/overview` endpoint requires a valid JWT token in the `Authorization: Bearer <token>` header
- Query parameters are case-sensitive
- Filtering logic handles both string and ObjectId formats for opportunity IDs
- Deadline calculations prioritize stage deadlines over registration deadlines
