# Search API Documentation

This document describes the search endpoints that enable searching through templates, uploads, and generated portfolios.

## Overview

The search system provides full-text search capabilities across three collections:
- **Templates**: HTML portfolio templates
- **Uploads**: User-uploaded files (PDFs, documents, images)
- **Portfolios**: Generated portfolio files

All searches use MongoDB text indices for efficient full-text matching.

---

## Endpoints

### 1. Universal Search
**GET** `/api/search`

Search across all content types with a single query.

**Query Parameters:**
- `q` (required): Search query (minimum 2 characters)
- `type` (optional): Filter by type - `all` (default), `templates`, `uploads`, `portfolios`
- `limit` (optional): Results per category (default: 10, max: 20)

**Authentication:** Not required

**Example:**
```bash
curl "http://localhost:3001/api/search?q=resume&type=all"
```

**Response:**
```json
{
  "templates": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "name": "creative_clean",
      "description": "Creative Clean Portfolio",
      "category": "portfolio",
      "filename": "creative_clean.html",
      "type": "template"
    }
  ],
  "uploads": [
    {
      "_id": "507f1f77bcf86cd799439012",
      "filename": "resume_2024.pdf",
      "mimetype": "application/pdf",
      "size": 245678,
      "uploaded_by": "user_id_123",
      "uploaded_at": "2024-05-08T10:30:00Z",
      "type": "upload"
    }
  ],
  "portfolios": [
    {
      "_id": "507f1f77bcf86cd799439013",
      "username": "john_doe",
      "title": "John Doe - Software Engineer",
      "content": "Technical skills: JavaScript, React, Node.js...",
      "filename": "john_doe-abc123.html",
      "created_at": "2024-05-01T15:45:00Z",
      "user_id": "user_id_456",
      "type": "portfolio"
    }
  ],
  "total": 3
}
```

---

### 2. Template Search
**GET** `/api/search/templates`

Search for portfolio templates.

**Query Parameters:**
- `q` (required): Search query (minimum 2 characters)

**Authentication:** Not required

**Example:**
```bash
curl "http://localhost:3001/api/search/templates?q=minimal"
```

**Response:**
```json
[
  {
    "_id": "507f1f77bcf86cd799439011",
    "name": "swiss_minimal",
    "description": "Swiss Minimal Portfolio Template",
    "category": "portfolio",
    "filename": "swiss_minimal.html",
    "created_at": "2024-05-08T10:00:00Z"
  }
]
```

**Template Categories:**
- `portfolio` - General portfolio templates
- `resume` - Resume templates

---

### 3. Upload Search
**GET** `/api/search/uploads`

Search user's uploaded files (authentication required).

**Query Parameters:**
- `q` (required): Search query (minimum 2 characters)

**Authentication:** Required (Bearer token)

**Example:**
```bash
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3001/api/search/uploads?q=cv"
```

**Response:**
```json
[
  {
    "_id": "507f1f77bcf86cd799439012",
    "filename": "cv_john_doe.pdf",
    "mimetype": "application/pdf",
    "size": 245678,
    "uploaded_at": "2024-05-08T10:30:00Z",
    "url": "/uploads/cv_john_doe.pdf"
  }
]
```

**Supported MIME Types:**
- `application/pdf` - PDF files
- `image/jpeg`, `image/png` - Images
- `application/msword` - Word documents
- `application/octet-stream` - Other binary files

---

### 4. Portfolio Search
**GET** `/api/search/portfolios`

Search generated portfolios.

**Query Parameters:**
- `q` (required): Search query (minimum 2 characters)

**Authentication:** Not required

**Example:**
```bash
curl "http://localhost:3001/api/search/portfolios?q=john"
```

**Response:**
```json
[
  {
    "_id": "507f1f77bcf86cd799439013",
    "username": "john_doe",
    "title": "John Doe - Full Stack Developer",
    "content": "Skills: JavaScript, React, Node.js, MongoDB... (first 300 chars)",
    "filename": "john_doe-c92d416e.html",
    "created_at": "2024-05-01T15:45:00Z",
    "url": "/portfolios/john_doe-c92d416e.html"
  }
]
```

---

### 5. Unified Search (All Types)
**GET** `/api/search/all`

Search all types with a single call, optimized for frontend.

**Query Parameters:**
- `q` (required): Search query (minimum 2 characters)
- `limit` (optional): Results per category (default: 5, max: 20)

**Authentication:** Not required

**Example:**
```bash
curl "http://localhost:3001/api/search/all?q=design&limit=10"
```

**Response:**
```json
{
  "templates": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "name": "neon_glass",
      "description": "Neon Glass Template",
      "category": "portfolio",
      "type": "template"
    }
  ],
  "portfolios": [
    {
      "_id": "507f1f77bcf86cd799439013",
      "username": "designer_jane",
      "title": "Jane's Design Portfolio",
      "type": "portfolio"
    }
  ],
  "uploads": [
    {
      "_id": "507f1f77bcf86cd799439012",
      "filename": "design_guidelines.pdf",
      "mimetype": "application/pdf",
      "type": "upload"
    }
  ]
}
```

---

## MongoDB Collections Schema

### templates
```javascript
{
  _id: ObjectId,
  name: String,              // Template name (e.g., "creative_clean")
  filename: String,          // Original filename
  category: String,          // "portfolio" or "resume"
  description: String,       // Template description
  content_preview: String,   // First 500 chars of HTML
  created_at: Date,
  file_size: Number,
  type: String              // Always "html"
}
```

### uploads
```javascript
{
  _id: ObjectId,
  filename: String,          // Original filename
  mimetype: String,          // MIME type (application/pdf, etc.)
  size: Number,             // File size in bytes
  uploaded_at: Date,
  url: String,              // Relative URL to file
  user_id: String,          // User who uploaded
  status: String            // "stored", "processing", "deleted"
}
```

### portfolios
```javascript
{
  _id: ObjectId,
  filename: String,          // Generated filename
  username: String,          // Portfolio owner username
  title: String,            // Portfolio title (from HTML <title>)
  content: String,          // First 1000 chars for preview
  full_content: String,     // Complete HTML content
  created_at: Date,
  url: String,              // Relative URL to portfolio
  user_id: String,          // Associated user (if available)
  status: String            // "published", "draft", "archived"
}
```

---

## Search Indices

Full-text search indices are automatically created on startup:

```javascript
// Templates
templates.createIndex({ name: "text", description: "text", category: "text" })

// Uploads  
uploads.createIndex({ filename: "text", mimetype: "text", user_id: 1 })

// Portfolios
portfolios.createIndex({ username: "text", title: "text", content: "text", user_id: 1 })
```

---

## Seeding Search Data

Populate collections from your Python backend files:

```bash
# Seed from backend directory
node scripts/seed-search-data.js /path/to/python/backend

# Or use environment variable
export BACKEND_PATH=/path/to/python/backend
node scripts/seed-search-data.js
```

This script reads from:
- `backend/templates/` → templates collection
- `backend/uploads/` → uploads collection
- `backend/generated_portfolios/` → portfolios collection

---

## Query Syntax

MongoDB text search supports:

| Syntax | Meaning |
|--------|---------|
| `word` | Exact word match |
| `"phrase"` | Exact phrase |
| `word1 word2` | Multiple words (OR) |
| `-word` | Exclude word |

**Examples:**
```bash
# Search for "javascript" or "react"
/api/search?q=javascript react

# Search for exact phrase
/api/search?q="full stack developer"

# Exclude "junior"
/api/search?q=developer -junior
```

---

## Error Handling

All search endpoints return appropriate HTTP status codes:

| Status | Meaning |
|--------|---------|
| 200 | Search successful |
| 400 | Invalid query (< 2 chars) or missing parameter |
| 401 | Unauthorized (for authenticated endpoints) |
| 500 | Server error |

**Error Response:**
```json
{
  "detail": "Search query must be at least 2 characters."
}
```

---

## Performance Considerations

- Text indices are automatically maintained by MongoDB
- Search results are limited to prevent large responses
- Authenticated upload search is scoped to user_id
- Results are sorted by relevance score (MongoDB default)

---

## Frontend Integration

### Example React Hook
```javascript
const [searchResults, setSearchResults] = useState(null);

const search = async (query) => {
  if (query.length < 2) return;
  
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
  const data = await res.json();
  setSearchResults(data);
};

// Usage
<input onChange={(e) => search(e.target.value)} placeholder="Search..." />

{searchResults && (
  <div>
    <h3>Templates ({searchResults.templates.length})</h3>
    <h3>Portfolios ({searchResults.portfolios.length})</h3>
    <h3>Uploads ({searchResults.uploads.length})</h3>
  </div>
)}
```

---

## Rate Limiting

Search endpoints are subject to the general rate limiter:
- 200 requests per 15 minutes per IP
- Use `limit` parameter to reduce result size if needed

---

## Next Steps

1. Run seeding script to populate collections
2. Test search endpoints with curl or Postman
3. Integrate search UI into frontend
4. Monitor search performance and adjust indices if needed
