package com.google.appinventor.components.runtime;
import java.util.ArrayList;
import java.util.List;
public class EventDispatcher {
  public static final List<String> names = new ArrayList<>();
  public static final List<Object[]> args = new ArrayList<>();
  public static boolean dispatchEvent(Component component, String event, Object... values) {
    names.add(event);
    args.add(values);
    return true;
  }
}
