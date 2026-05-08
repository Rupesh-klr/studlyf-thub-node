# File Serving Configuration

This document explains how the Node backend serves uploaded files and static assets.

## Overview

The Node backend now serves uploaded files from the `/uploads` directory using Express static file middleware with CORS support.

## Directory Structure

```
backend-nodejs/
├── uploads/
│   ├── ads/                    # Ad media files (images, videos)
│   ├── lessons/                # Course lesson files
│   └── [other files]           # User uploads
├── generated_portfolios/       # Generated portfolio HTML files
├── templates/                  # Portfolio templates
└── src/server.js
```

## Configuration

### Environment Variables

```bash
# Optional: Override default uploads directory
UPLOADS_DIR=/custom/path/to/uploads

# Optional: Set backend base URL
BACKEND_URL=http://localhost:3001
```

If `UPLOADS_DIR` is not set, it defaults to: `{project_root}/uploads`

## Endpoints

### Serve Uploaded Files

**GET** `/uploads/ads/<filename>`
- Serve files from `uploads/ads/` directory
- Example: `/uploads/ads/ac801d26-2e4d-42d7-8f4a-ec1a3670be52.png`

**GET** `/uploads/lessons/<filename>`
- Serve files from `uploads/lessons/` directory

**GET** `/uploads/<any-path>`
- Serve files from any subdirectory in uploads
- Examples:
  - `/uploads/resumes/cv.pdf`
  - `/uploads/documents/report.docx`

## Features

### ✅ Static File Serving
- Express static middleware configured for `/uploads`
- Automatic MIME type detection
- Security: Directory traversal protection

### ✅ CORS Support
- All uploaded files accessible with CORS headers
- `Access-Control-Allow-Origin: *`
- Allows frontend to load images, videos, PDFs

### ✅ Caching
- Client-side caching enabled: 24 hours
- `Cache-Control: public, max-age=86400`
- Reduces bandwidth and improves performance

### ✅ Error Handling
- 404 for missing files
- 403 for directory traversal attempts
- Graceful error responses

## Usage Examples

### JavaScript/Frontend
```javascript
// Load image from uploads
const imageUrl = 'http://localhost:3001/uploads/ads/ac801d26-2e4d-42d7-8f4a-ec1a3670be52.png';
const img = new Image();
img.src = imageUrl;

// Or in React
<img src="/uploads/ads/ac801d26-2e4d-42d7-8f4a-ec1a3670be52.png" alt="Ad" />

// Download PDF
<a href="/uploads/resumes/cv.pdf" download>Download CV</a>
```

### API Endpoints
```bash
# Direct file access
curl http://localhost:3001/uploads/ads/ac801d26-2e4d-42d7-8f4a-ec1a3670be52.png \
  --output ad.png

# Multiple files
curl -O http://localhost:3001/uploads/ads/filename1.png
curl -O http://localhost:3001/uploads/lessons/lesson.pdf
```

## Security Considerations

### ✅ Implemented Protections
- **Directory Traversal Prevention**: `../../../etc/passwd` attacks blocked
- **CORS Controlled**: Set to allow specific origins in production
- **No Script Execution**: Static files served with proper headers
- **Helmet Middleware**: Security headers applied

### ⚠️ Production Recommendations
1. **Restrict CORS origins** (not `*`):
   ```javascript
   // In production, use specific domains
   const ALLOWED_ORIGINS = [
     'https://studlyff.vercel.app',
     'https://studlyff.onrender.com'
   ];
   ```

2. **Use CDN/S3** for large files:
   - Reduce server load
   - Improve performance globally
   - Enable caching strategies

3. **Virus Scanning**: Implement file upload validation
   - File type checking
   - Size limits
   - Content analysis

4. **Access Control**: Restrict certain file types
   - Block executable files
   - Only allow safe MIME types

## Testing

### Test File Serving

```bash
# Start backend
npm start

# In another terminal, test file serving
node scripts/test-file-serving.js

# Or use curl
curl -v http://localhost:3001/uploads/ads/ac801d26-2e4d-42d7-8f4a-ec1a3670be52.png

# Or wget
wget http://localhost:3001/uploads/ads/ac801d26-2e4d-42d7-8f4a-ec1a3670be52.png
```

## Troubleshooting

### 404 Not Found
**Problem**: File returns 404 even though it exists locally

**Solutions**:
1. Verify file exists: `ls uploads/ads/filename.png`
2. Check file permissions: `chmod 644 uploads/ads/filename.png`
3. Verify correct path in URL
4. Restart backend: `npm start`

### CORS Issues
**Problem**: Browser console shows CORS error

**Solution**: Check CORS middleware:
```javascript
// Already configured with wildcard
app.use(cors(buildCorsOptions(corsPolicy)));
```

### Large File Download Slow
**Problem**: Taking too long to download

**Solutions**:
1. Check server bandwidth
2. Use CDN for production
3. Enable gzip compression:
   ```javascript
   app.use(express.compress());
   ```
4. Implement range requests for streaming

### Permission Denied
**Problem**: `Error: Permission denied`

**Solution**: Fix file permissions:
```bash
chmod -R 755 uploads/
chmod -R 644 uploads/ads/
chmod -R 644 uploads/lessons/
```

## Deployment

### Render.com
1. Create `uploads/` directory at project root
2. Add to `.gitignore`:
   ```
   uploads/
   ```
3. Upload files via API or sync from backup
4. Configure `UPLOADS_DIR` env var if different path

### Docker
```dockerfile
# In Dockerfile
RUN mkdir -p /app/uploads/ads
RUN mkdir -p /app/uploads/lessons
VOLUME /app/uploads
```

### Manual Sync
```bash
# Copy files from Python backend to Node backend
cp -r /path/to/python/backend/uploads/* \
      /path/to/node/backend/uploads/
```

## API Integration

### Upload File Endpoint (Future)
```javascript
app.post("/api/uploads", authRequired, async (req, res) => {
  // Handle file uploads
  // Store in uploads/ directory
  // Return file URL for referencing
});
```

### Get File Info Endpoint (Future)
```javascript
app.get("/api/uploads/:category/info/:filename", async (req, res) => {
  // Return file metadata
  // Size, mime type, created date
});
```

## Performance Tips

1. **Use CDN**: CloudFront, Cloudflare, etc.
2. **Enable Caching**: Already configured (24h)
3. **Compress Images**: Use optimization tools before upload
4. **Lazy Load**: Load images only when visible
5. **Use WebP Format**: Modern browsers support for smaller files

## Links

- [Express Static Middleware](https://expressjs.com/en/starter/static-files.html)
- [CORS Configuration](https://enable-cors.org/)
- [HTTP Caching Headers](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching)
