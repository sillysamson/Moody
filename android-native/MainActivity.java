package com.synapse.moodys;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HapticPlugin.class);
        registerPlugin(BackPlugin.class);
        registerPlugin(StepsPlugin.class);
        registerPlugin(BioPlugin.class);
        registerPlugin(AiPlugin.class);
        super.onCreate(savedInstanceState);
        // run at the screen's highest refresh rate (90 / 120 Hz) at the current resolution
        if (android.os.Build.VERSION.SDK_INT >= 23) {
            android.view.Display display = getWindowManager().getDefaultDisplay();
            android.view.Display.Mode now = display.getMode(), best = now;
            for (android.view.Display.Mode mode : display.getSupportedModes()) {
                if (mode.getPhysicalWidth() == now.getPhysicalWidth() && mode.getPhysicalHeight() == now.getPhysicalHeight()
                        && mode.getRefreshRate() > best.getRefreshRate()) best = mode;
            }
            android.view.WindowManager.LayoutParams attrs = getWindow().getAttributes();
            attrs.preferredDisplayModeId = best.getModeId();
            getWindow().setAttributes(attrs);
        }
    }
}
