package com.synapse.moodys;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;
import android.os.StatFs;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

// Reports what this phone could run. No model and no inference library are bundled.
@CapacitorPlugin(name = "Ai")
public class AiPlugin extends Plugin {
    @PluginMethod
    public void deviceInfo(PluginCall call) {
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(memory);
        File model = new File(getContext().getFilesDir(), "models/model.litertlm");
        JSObject o = new JSObject();
        o.put("sdk", Build.VERSION.SDK_INT);
        o.put("abi64", Build.SUPPORTED_64_BIT_ABIS.length > 0);
        o.put("lowRam", am.isLowRamDevice());
        o.put("ramMB", memory.totalMem / 1048576L);
        o.put("freeMB", new StatFs(getContext().getFilesDir().getPath()).getAvailableBytes() / 1048576L);
        o.put("hasModel", model.isFile());
        o.put("modelPath", model.getAbsolutePath());
        call.resolve(o);
    }
}
