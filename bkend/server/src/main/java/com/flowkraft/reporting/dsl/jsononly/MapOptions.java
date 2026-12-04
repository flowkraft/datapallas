package com.flowkraft.reporting.dsl.jsononly;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Map widget options DTO — configuration for the rb-map web component.
 *
 * Mirrors the RbMap.wc.svelte `options` prop shape.
 */
public class MapOptions {

    // 'auto' | 'region' (choropleth) | 'pin' | 'grid'
    private String mapType;

    // 'auto' | 'us_states' | 'world_countries'
    private String region;

    // Numeric measure column for the color ramp
    private String field;

    // Region column for choropleth matching (state / country)
    private String regionField;

    // Latitude column (for pin maps)
    private String latitudeField;

    // Longitude column (for pin maps)
    private String longitudeField;

    // Optional explicit GeoJSON URL override
    private String geoJsonUrl;

    // feature.properties key to match rows against
    private String geoJsonKey;

    // Tile server URL (OpenStreetMap compatible)
    private String tileUrl;

    // Attribution text displayed on the map
    private String attribution;

    // Color scale array (CSS colors) for choropleth ramp
    private List<String> colorScale = new ArrayList<>();

    // Initial zoom level (null = auto-fit)
    private Integer zoom;

    // Initial center [lat, lon] (null = auto-fit)
    private List<Double> center = new ArrayList<>();

    // When true, pan/zoom to fit visible features on load
    private Boolean fitBounds;

    // When true, a click on a region or a point selects its region value, as a slicer pick does
    private Boolean clicksFilter;

    // Named blocks for multi-component reports
    private Map<String, MapOptions> namedOptions = new LinkedHashMap<>();

    public String getMapType() { return mapType; }
    public void setMapType(String mapType) { this.mapType = mapType; }

    public String getRegion() { return region; }
    public void setRegion(String region) { this.region = region; }

    public String getField() { return field; }
    public void setField(String field) { this.field = field; }

    public String getRegionField() { return regionField; }
    public void setRegionField(String regionField) { this.regionField = regionField; }

    public String getLatitudeField() { return latitudeField; }
    public void setLatitudeField(String latitudeField) { this.latitudeField = latitudeField; }

    public String getLongitudeField() { return longitudeField; }
    public void setLongitudeField(String longitudeField) { this.longitudeField = longitudeField; }

    public String getGeoJsonUrl() { return geoJsonUrl; }
    public void setGeoJsonUrl(String geoJsonUrl) { this.geoJsonUrl = geoJsonUrl; }

    public String getGeoJsonKey() { return geoJsonKey; }
    public void setGeoJsonKey(String geoJsonKey) { this.geoJsonKey = geoJsonKey; }

    public String getTileUrl() { return tileUrl; }
    public void setTileUrl(String tileUrl) { this.tileUrl = tileUrl; }

    public String getAttribution() { return attribution; }
    public void setAttribution(String attribution) { this.attribution = attribution; }

    public List<String> getColorScale() { return colorScale; }
    public void setColorScale(List<String> colorScale) { this.colorScale = colorScale; }

    public Integer getZoom() { return zoom; }
    public void setZoom(Integer zoom) { this.zoom = zoom; }

    public List<Double> getCenter() { return center; }
    public void setCenter(List<Double> center) { this.center = center; }

    public Boolean getFitBounds() { return fitBounds; }
    public void setFitBounds(Boolean fitBounds) { this.fitBounds = fitBounds; }

    public Boolean getClicksFilter() { return clicksFilter; }
    public void setClicksFilter(Boolean clicksFilter) { this.clicksFilter = clicksFilter; }

    public Map<String, MapOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, MapOptions> namedOptions) { this.namedOptions = namedOptions; }
}
