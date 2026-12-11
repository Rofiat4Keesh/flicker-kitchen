# Local preview on a Windows PC

A private test copy of the Storefront and Admin Portal that runs only on your PC.
**For review only, not production.** No live payments; its data is test data in the
project's `.preview\` folder.

## You need
- Windows 10 or 11 (64-bit) and an internet connection for the first run.
- **Node.js LTS** from https://nodejs.org.
- PostgreSQL does **not** need installing: the script downloads a portable copy (about 300 MB)
  into the project folder. If PostgreSQL is already installed, the script uses it.

## Steps
1. Download the code as a ZIP:
   https://github.com/Rofiat4Keesh/flicker-kitchen/archive/refs/heads/main.zip
2. Right-click the ZIP → **Extract All**. Pick a short folder such as `C:\flicker`.
3. Open the extracted folder and double-click **`start-preview.bat`**.
   - If Windows shows "Windows protected your PC", click **More info → Run anyway**.
   - If Windows Firewall asks about Node.js or PostgreSQL, you can choose **Cancel**: the preview
     only needs your own PC.
4. The first run takes several minutes (download, install, build). It asks once for an email and a
   password (12+ characters) for your Admin Portal login.
5. Your browser opens:
   - Shop: http://localhost:3000
   - Admin Portal: http://localhost:3000/admin
   On an empty database the first run adds four demo products (SKU `DEMO-…`) so you can try
   Add to cart, the cart and the wishlist. Delete or archive them in the Admin Portal any time.
6. To stop, go back to the black window and press **Enter**.

### Testing CJdropshipping locally
Create the file `apps\admin\.env.local` (in the extracted folder) containing one line:
`CJ_API_KEY=your-CJ-API-key`, then run `start-preview.bat`. The key stays on your PC (`.env*` files are
never committed). In the Admin Portal: **Currency** → record a USD rate; **CJdropshipping** → Test CJ
connection; **Kitchen review (CJ)** → Find kitchen utensils → Approve. Approved products appear in the
local shop at http://localhost:3000. This uses the local preview database, not the live shop.

The next time, double-click `start-preview.bat` again: it starts in under a minute.
After downloading a newer version of the code into a new folder, the first run builds again.

### Already running an older copy?
Download the ZIP again, extract it into a **new** folder, and double-click `start-preview.bat`.
If you use the commands instead (`npm run dev`), run `npm install`, `npm run db:deploy` and
`npm run db:seed:demo` first.

## If something goes wrong
- Look at the red **PROBLEM:** message in the window, or the `.log` files in `.preview\`.
- "port already in use": another program is using port 3000, 3001 or 55433. Restart the PC and try again.
- To start completely fresh, stop the preview and delete the `.preview` folder.
- PostgreSQL fails to start with a missing `VCRUNTIME140.dll` / `MSVCP140.dll` message: install the
  Microsoft Visual C++ Redistributable (x64) from https://aka.ms/vs/17/release/vc_redist.x64.exe and retry.

> Status: **implemented but not verified.** The script has been reviewed but not yet run on a
> Windows PC (the development environment cannot run Windows). Report any red PROBLEM message.
