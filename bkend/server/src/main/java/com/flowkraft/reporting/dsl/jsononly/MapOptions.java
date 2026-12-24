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

    // The number: the colors of a region map and a heat map, the sizes of points. Without one the map counts its rows
    private String field;

    // The column with the countries or states; on a map of points, the one with their names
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

    // An author's own colors (CSS colors), from the smallest number to the largest
    private List<String> colorScale = new ArrayList<>();

    // Initial zoom level (null = auto-fit)
    private Integer zoom;

    // Initial center [lat, lon] (null = auto-fit)
    private List<Double> center = new ArrayList<>();

    // When true, pan/zoom to fit visible features on load
    private Boolean fitBounds;

    // What the number is called in the legend and the tooltips; its column says it otherwise
    private String label;

    // How the number is written, as in ValueOptions
    private String format;

    // ISO 4217 code, for the format 'currency'
    private String currency;

    // Decimals of the number
    private Integer decimals;

    // Large numbers short: 1.2K
    private Boolean compact;

    // Text before the number
    private String prefix;

    // Text after the number
    private String suffix;

    // Name of a color set ('default', 'warm', 'cool', 'pastel', 'mono'): the map is drawn in shades of its first color
    private String palette;

    // What the colors, or the sizes of the points, mean; shown unless false
    private Boolean legend;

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

    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }

    public String getFormat() { return format; }
    public void setFormat(String format) { this.format = format; }

    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }

    public Integer getDecimals() { return decimals; }
    public void setDecimals(Integer decimals) { this.decimals = decimals; }

    public Boolean getCompact() { return compact; }
    public void setCompact(Boolean compact) { this.compact = compact; }

    public String getPrefix() { return prefix; }
    public void setPrefix(String prefix) { this.prefix = prefix; }

    public String getSuffix() { return suffix; }
    public void setSuffix(String suffix) { this.suffix = suffix; }

    public String getPalette() { return palette; }
    public void setPalette(String palette) { this.palette = palette; }

    public Boolean getLegend() { return legend; }
    public void setLegend(Boolean legend) { this.legend = legend; }

    public Map<String, MapOptions> getNamedOptions() { return namedOptions; }
    public void setNamedOptions(Map<String, MapOptions> namedOptions) { this.namedOptions = namedOptions; }
}
