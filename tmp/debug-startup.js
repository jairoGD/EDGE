const { chromium } = require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 await page.goto('http://127.0.0.1:8080/?v='+Date.now(),{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(2000);
 await page.screenshot({path:'tmp/step0.png'});
 const np=page.locator('button:has-text("New Project")').first();
 if(await np.isVisible().catch(()=>false)){
   await np.click().catch(()=>{});
   await page.waitForTimeout(3000);
   await page.screenshot({path:'tmp/step1_new_project.png'});
 }
 const op=page.locator('button:has-text("Open Project")').first();
 if(await op.isVisible().catch(()=>false)){
   await op.click().catch(()=>{});
   await page.waitForTimeout(2000);
   await page.screenshot({path:'tmp/step2_open_project.png'});
 }
 const selectBtn=page.locator('button:has-text("Select Folder")').first();
 if(await selectBtn.isVisible().catch(()=>false)){
   await page.locator('input').first().fill('C:/Users/Jairo/Desktop/game engine').catch(()=>{});
   await page.keyboard.press('Enter').catch(()=>{});
   await page.waitForTimeout(500);
   await selectBtn.click().catch(()=>{});
   await page.waitForTimeout(2500);
   await page.screenshot({path:'tmp/step3_after_select.png'});
 }
 await browser.close();
})();
