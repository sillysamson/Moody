package com.synapse.moodys;

import android.Manifest;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

// The phone's own step counter (Sensor.TYPE_STEP_COUNTER): a running total of steps since the phone last restarted,
// counted by the hardware even while the app is closed. The web side turns it into per-day totals.
@CapacitorPlugin(
    name = "Steps",
    permissions = { @Permission(strings = { Manifest.permission.ACTIVITY_RECOGNITION }, alias = "activity") }
)
public class StepsPlugin extends Plugin {
    private SensorManager sm;

    @Override
    public void load() {
        sm = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
    }

    private boolean granted() {
        // ACTIVITY_RECOGNITION is a runtime permission from Android 10 (API 29); before that it is not needed
        return Build.VERSION.SDK_INT < 29 || getPermissionState("activity") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject o = new JSObject();
        o.put("supported", sm != null && sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null);
        o.put("granted", granted());
        call.resolve(o);
    }

    // One reading of the running total. A step counter reports its current value as soon as a listener attaches.
    @PluginMethod
    public void read(final PluginCall call) {
        if (!granted()) { call.reject("permission"); return; }
        final Sensor s = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null) { call.reject("unsupported"); return; }
        final Handler h = new Handler(Looper.getMainLooper());
        final boolean[] done = { false };
        final SensorEventListener[] holder = new SensorEventListener[1];
        holder[0] = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent e) {
                if (done[0]) return;
                done[0] = true;
                sm.unregisterListener(this);
                JSObject o = new JSObject();
                o.put("steps", (double) e.values[0]);
                call.resolve(o);
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };
        sm.registerListener(holder[0], s, SensorManager.SENSOR_DELAY_NORMAL, h);
        h.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (done[0]) return;
                done[0] = true;
                sm.unregisterListener(holder[0]);
                call.reject("timeout");
            }
        }, 3000);
    }
}
