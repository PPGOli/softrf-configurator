import com.google.appinventor.components.runtime.EventDispatcher;
import com.google.appinventor.components.runtime.Form;
import java.util.Arrays;
import softrf.softrf.SoftRF;

public class SoftRFNmeaTest {
  private static String frame(String body) {
    int sum = 0;
    for (char c : body.toCharArray()) sum ^= c;
    return "$" + body + "*" + String.format("%02X", sum) + "\r\n";
  }
  private static void check(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }
  private static void clear() {
    EventDispatcher.names.clear();
    EventDispatcher.args.clear();
  }
  public static void main(String[] args) {
    SoftRF parser = new SoftRF(() -> new Form());
    String gga = frame("GNGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,");
    String rmc = frame("GPRMC,123519,A,4807.038,N,01131.000,E,22.4,84.4,230394");
    String basicTraffic = frame("PFLAA,1,100,-200,30,1,ABCDEF,90,,12,1.2,7");
    String m1Traffic = frame("PFLAA,1,100,-200,30,1,ABCDEF!FAN_ABCDEF,90,,12,1.2,7,0,0,-72");
    String combined = gga + rmc + basicTraffic + m1Traffic;
    for (int i = 0; i < combined.length(); i += 7) {
      parser.ConsumeNMEA(combined.substring(i, Math.min(i + 7, combined.length())));
    }
    check(EventDispatcher.names.equals(Arrays.asList("GNGGA", "GPRMC", "PFLAA", "PFLAA")),
        "fragmented and consecutive frames must all dispatch");
    Object[] fix = EventDispatcher.args.get(0);
    check(Math.abs((Float) fix[6] - 545.4f) < 0.01f, "GGA altitude");
    check(Math.abs((Float) fix[7] - 46.9f) < 0.01f, "GGA geoid separation");
    Object[] target = EventDispatcher.args.get(3);
    check(target[5].equals("ABCDEF!FAN_ABCDEF") && (Float) target[12] == -72f, "extended PFLAA");
    clear();
    parser.ConsumeNMEA("$PFLAA,broken*00\r\n$truncated" + basicTraffic + "$partial*" + m1Traffic);
    check(EventDispatcher.names.equals(Arrays.asList("PFLAA", "PFLAA")), "bad and truncated frames must not block later frames");
    clear();
    parser.ConsumeNMEA(frame("PFLAA,0,,2,3,1,ABCDEF,90,,10,0,7"));
    check(EventDispatcher.names.isEmpty(), "missing relative coordinates must not create traffic");
    parser.ConsumeNMEA(frame("GPRMC,123519,A,,N,01131.000,E,0,0,230394"));
    check(EventDispatcher.names.equals(Arrays.asList("GPRMC")) && EventDispatcher.args.get(0)[1].equals("V"),
        "missing coordinates must invalidate the position");
    clear();
    parser.ConsumeNMEA(frame("PFLAU,0,1,1,1,0,,0,,,"));
    check(EventDispatcher.names.equals(Arrays.asList("PFLAU")), "PFLAU empty trailing fields");
    System.out.println("SoftRF NMEA parser tests passed.");
  }
}
