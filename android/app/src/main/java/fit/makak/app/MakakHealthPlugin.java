package fit.makak.app;

import android.content.Intent;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.*;
import android.health.connect.datatypes.Record;
import android.net.Uri;
import android.os.Build;
import android.os.OutcomeReceiver;
import android.provider.Settings;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.json.JSONArray;

@CapacitorPlugin(name = "MakakHealth", permissions = {
    @Permission(alias = "steps", strings = {"android.permission.health.READ_STEPS"}),
    @Permission(alias = "distance", strings = {"android.permission.health.READ_DISTANCE"}),
    @Permission(alias = "sleep", strings = {"android.permission.health.READ_SLEEP"}),
    @Permission(alias = "workout", strings = {"android.permission.health.READ_EXERCISE"}),
    @Permission(alias = "weight", strings = {"android.permission.health.READ_WEIGHT"}),
    @Permission(alias = "energy", strings = {"android.permission.health.READ_ACTIVE_CALORIES_BURNED"}),
    @Permission(alias = "heartRate", strings = {"android.permission.health.READ_HEART_RATE"}),
    @Permission(alias = "restingHeartRate", strings = {"android.permission.health.READ_RESTING_HEART_RATE"}),
    @Permission(alias = "hrv", strings = {"android.permission.health.READ_HEART_RATE_VARIABILITY"}),
    @Permission(alias = "spo2", strings = {"android.permission.health.READ_OXYGEN_SATURATION"})
})
public class MakakHealthPlugin extends Plugin {
    private static final List<String> CATEGORIES = java.util.Arrays.asList("steps", "distance", "sleep", "sleepStage", "workout",
        "weight", "energy", "heartRate", "restingHeartRate", "hrv", "spo2");

    private boolean available() {
        return Build.VERSION.SDK_INT >= 34 && getContext().getSystemService(HealthConnectManager.class) != null;
    }

    private String alias(String key) {
        return key.equals("sleepStage") ? "sleep" : key;
    }

    private JSObject snapshot() {
        boolean available = available();
        JSArray types = new JSArray();
        JSArray grants = new JSArray();
        if (available) {
            for (String key : CATEGORIES) {
                types.put(key);
                if (getPermissionState(alias(key)) == PermissionState.GRANTED) grants.put(key);
            }
        }
        return new JSObject().put("status", available ? "available" : "unavailable").put("categories", types).put("allowed", grants);
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(snapshot());
    }

    private List<String> categories(PluginCall call) {
        JSONArray values = call.getArray("categories", new JSArray());
        var result = new LinkedHashSet<String>();
        for (int i = 0; i < values.length(); i++) {
            String key = values.optString(i);
            if (CATEGORIES.contains(key)) result.add(key);
        }
        return new ArrayList<>(result);
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        if (!available()) { call.resolve(snapshot()); return; }
        String[] permissions = categories(call).stream().map(this::alias).distinct()
            .filter(key -> getPermissionState(key) != PermissionState.GRANTED).toArray(String[]::new);
        if (permissions.length == 0) { call.resolve(snapshot()); return; }
        requestPermissionForAliases(permissions, call, "authorizationResult");
    }

    @PermissionCallback
    private void authorizationResult(PluginCall call) {
        call.resolve(snapshot());
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        Intent settings = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + getContext().getPackageName()));
        getActivity().startActivity(settings);
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34 || !available()) { call.reject("Health Connect недоступен."); return; }
        try {
            Instant start = Instant.parse(call.getString("start", ""));
            Instant end = Instant.parse(call.getString("end", ""));
            if (!end.isAfter(start) || Duration.between(start, end).toDays() > 31) {
                call.reject("Выберите период не более 31 дня."); return;
            }
            List<String> selected = categories(call).stream()
                .filter(key -> getPermissionState(alias(key)) == PermissionState.GRANTED).collect(java.util.stream.Collectors.toList());
            var service = getContext().getSystemService(HealthConnectManager.class);
            var range = new TimeInstantRangeFilter.Builder().setStartTime(start).setEndTime(end).build();
            new Reader(service, range, call).next(selected, 0);
        } catch (RuntimeException error) {
            call.reject("Не удалось открыть выбранный период Health Connect.", error);
        }
    }

    @RequiresApi(34)
    private final class Reader {
        private final HealthConnectManager service;
        private final TimeInstantRangeFilter range;
        private final PluginCall call;
        private final JSArray output = new JSArray();
        private int errors;

        private Reader(HealthConnectManager service, TimeInstantRangeFilter range, PluginCall call) {
            this.service = service; this.range = range; this.call = call;
        }

        private void next(List<String> keys, int index) {
            if (index >= keys.size()) {
                if (!keys.isEmpty() && errors == keys.size()) call.reject("Не удалось прочитать выбранные категории Health Connect.");
                else call.resolve(new JSObject().put("records", output));
                return;
            }
            String key = keys.get(index);
            Runnable done = () -> next(keys, index + 1);
            Runnable failed = () -> { errors++; done.run(); };
            Class<? extends Record> type = Map.<String, Class<? extends Record>>ofEntries(
                Map.entry("steps", StepsRecord.class), Map.entry("distance", DistanceRecord.class),
                Map.entry("sleep", SleepSessionRecord.class), Map.entry("sleepStage", SleepSessionRecord.class),
                Map.entry("workout", ExerciseSessionRecord.class), Map.entry("weight", WeightRecord.class),
                Map.entry("energy", ActiveCaloriesBurnedRecord.class), Map.entry("heartRate", HeartRateRecord.class),
                Map.entry("restingHeartRate", RestingHeartRateRecord.class), Map.entry("hrv", HeartRateVariabilityRmssdRecord.class),
                Map.entry("spo2", OxygenSaturationRecord.class)).get(key);
            if (type == null) { done.run(); return; }
            page(type, null, record -> append(key, record), done, failed);
        }

        private <T extends Record> void page(Class<T> type, Long token, Consumer<T> accept, Runnable done, Runnable failed) {
            var builder = new ReadRecordsRequestUsingFilters.Builder<>(type).setTimeRangeFilter(range).setPageSize(750);
            if (token != null) builder.setPageToken(token);
            try {
                service.readRecords(builder.build(), getContext().getMainExecutor(), new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
                    @Override public void onResult(ReadRecordsResponse<T> result) {
                        try {
                            for (T record : result.getRecords()) {
                                accept.accept(record);
                                if (output.length() > 25000) { call.reject("Выберите меньший период или меньше категорий."); return; }
                            }
                            long next = result.getNextPageToken();
                            if (next == -1L || result.getRecords().isEmpty()) done.run();
                            else if (token != null && next == token) failed.run();
                            else page(type, next, accept, done, failed);
                        } catch (RuntimeException error) {
                            call.reject("Ошибка обработки записи Health Connect.", error);
                        }
                    }
                    @Override public void onError(HealthConnectException error) { failed.run(); }
                });
            } catch (SecurityException error) { failed.run(); }
        }

        private void row(Record record, String key, String suffix, Instant start, Instant end, double value, String unit) {
            Metadata metadata = record.getMetadata();
            output.put(new JSObject().put("recordId", metadata.getId() + suffix).put("key", key)
                .put("start", start.toString()).put("end", end.toString()).put("value", value).put("unit", unit)
                .put("origin", metadata.getDataOrigin().getPackageName()));
        }

        private void append(String key, Record record) {
            if (record instanceof StepsRecord value) {
                row(value, key, "", value.getStartTime(), value.getEndTime(), value.getCount(), "count");
            } else if (record instanceof DistanceRecord value) {
                row(value, key, "", value.getStartTime(), value.getEndTime(), value.getDistance().getInMeters(), "m");
            } else if (record instanceof SleepSessionRecord value) {
                if (key.equals("sleep")) {
                    row(value, key, "", value.getStartTime(), value.getEndTime(),
                        Duration.between(value.getStartTime(), value.getEndTime()).toSeconds() / 60.0, "min");
                } else {
                    for (var stage : value.getStages()) {
                        row(value, key, ":" + stage.getStartTime().getEpochSecond(), stage.getStartTime(),
                            stage.getEndTime(), stage.getType(), "stage");
                    }
                }
            } else if (record instanceof ExerciseSessionRecord value) {
                row(value, key, "", value.getStartTime(), value.getEndTime(),
                    Duration.between(value.getStartTime(), value.getEndTime()).toSeconds() / 60.0, "min");
            } else if (record instanceof WeightRecord value) {
                row(value, key, "", value.getTime(), value.getTime(), value.getWeight().getInGrams() / 1000, "kg");
            } else if (record instanceof ActiveCaloriesBurnedRecord value) {
                row(value, key, "", value.getStartTime(), value.getEndTime(), value.getEnergy().getInCalories() / 1000, "kcal");
            } else if (record instanceof HeartRateRecord value) {
                int index = 0;
                for (var sample : value.getSamples()) {
                    row(value, key, ":" + index++, sample.getTime(), sample.getTime(), sample.getBeatsPerMinute(), "bpm");
                }
            } else if (record instanceof RestingHeartRateRecord value) {
                row(value, key, "", value.getTime(), value.getTime(), value.getBeatsPerMinute(), "bpm");
            } else if (record instanceof HeartRateVariabilityRmssdRecord value) {
                row(value, key, "", value.getTime(), value.getTime(), value.getHeartRateVariabilityMillis(), "ms");
            } else if (record instanceof OxygenSaturationRecord value) {
                row(value, key, "", value.getTime(), value.getTime(), value.getPercentage().getValue(), "%");
            }
        }
    }
}
